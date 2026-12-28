//! RGB to limited-range BT.709 I420 for a machine without a GPU: `rgbToI420` in
//! timelineVideoSource.ts, eight pixels at a time. After an edit, rebuild i420SimdWasm.ts with
//! `bun run build:i420`.
//!
//! The weights keep 15 fraction bits, so that one instruction multiplies eight channels. About one
//! byte in a thousand lands on the other side of a rounding and is one level off the TypeScript
//! tables; greys never are.
#![no_std]
use core::arch::wasm32::*;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    unreachable()
}

/// One sum's weights as 16-bit pairs: the low and high byte of a pixel, and its middle byte.
#[derive(Clone, Copy)]
struct Weights {
    outer: v128,
    middle: v128,
}

/// `at`: three weights by the byte they read (low, middle, high), with 31 fraction bits. `shift`
/// drops fraction bits until each weight has 15 and fits 16 bits.
unsafe fn weights(at: *const i32, shift: u32) -> Weights {
    let of = |i: usize| ((*at.add(i) + (1 << (shift - 1))) >> shift) & 0xffff;
    Weights {
        outer: i32x4_splat(of(0) | (of(2) << 16)),
        middle: i32x4_splat(of(1)),
    }
}

#[inline(always)]
fn split(pixels: v128) -> (v128, v128) {
    (
        v128_and(pixels, i32x4_splat(0x00ff_00ff)),
        v128_and(u32x4_shr(pixels, 8), i32x4_splat(0xff)),
    )
}

#[inline(always)]
fn sum(base: v128, outer: v128, middle: v128, w: &Weights) -> v128 {
    i32x4_add(
        i32x4_add(base, i32x4_dot_i16x8(outer, w.outer)),
        i32x4_dot_i16x8(middle, w.middle),
    )
}

/// `scaled`: Y, Cb and Cr, three weights each. `width` is a multiple of 8. `y`, `u`, `v`: the planes,
/// whose rows are `y_stride` and `y_stride / 2` bytes apart.
#[no_mangle]
pub unsafe extern "C" fn convert(
    pixels: *const u32,
    width: usize,
    height: usize,
    scaled: *const i32,
    y: *mut u8,
    u: *mut u8,
    v: *mut u8,
    y_stride: usize,
) {
    let (wy, wcb, wcr) = (
        weights(scaled, 16),
        weights(scaled.add(3), 14),
        weights(scaled.add(6), 14),
    );
    let luma = i32x4_splat((16 << 15) + (1 << 14));
    let chroma = i32x4_splat((128 << 17) + (1 << 16));
    let mut row = 0;
    while row < height {
        let top = pixels.add(row * width);
        let bottom = top.add(width);
        let y_top = y.add(row * y_stride);
        let y_bottom = y_top.add(y_stride);
        let chroma_at = row / 2 * (y_stride / 2);
        let mut x = 0;
        while x < width {
            let (ao, am) = split(v128_load(top.add(x) as *const v128));
            let (bo, bm) = split(v128_load(top.add(x + 4) as *const v128));
            let (co, cm) = split(v128_load(bottom.add(x) as *const v128));
            let (eo, em) = split(v128_load(bottom.add(x + 4) as *const v128));
            let upper = i16x8_narrow_i32x4(
                i32x4_shr(sum(luma, ao, am, &wy), 15),
                i32x4_shr(sum(luma, bo, bm, &wy), 15),
            );
            let lower = i16x8_narrow_i32x4(
                i32x4_shr(sum(luma, co, cm, &wy), 15),
                i32x4_shr(sum(luma, eo, em, &wy), 15),
            );
            let both = u8x16_narrow_i16x8(upper, lower);
            v128_store64_lane::<0>(both, y_top.add(x) as *mut u64);
            v128_store64_lane::<1>(both, y_bottom.add(x) as *mut u64);
            // Neighbours add up: eight columns become the four 2x2 blocks they belong to.
            let block = |l: v128, r: v128| {
                i16x8_add(
                    i32x4_shuffle::<0, 2, 4, 6>(l, r),
                    i32x4_shuffle::<1, 3, 5, 7>(l, r),
                )
            };
            let outer = block(i16x8_add(ao, co), i16x8_add(bo, eo));
            let middle = block(i16x8_add(am, cm), i16x8_add(bm, em));
            let pair = i16x8_narrow_i32x4(
                i32x4_shr(sum(chroma, outer, middle, &wcb), 17),
                i32x4_shr(sum(chroma, outer, middle, &wcr), 17),
            );
            let both = u8x16_narrow_i16x8(pair, pair);
            v128_store32_lane::<0>(both, u.add(chroma_at + x / 2) as *mut u32);
            v128_store32_lane::<1>(both, v.add(chroma_at + x / 2) as *mut u32);
            x += 8;
        }
        row += 2;
    }
}
