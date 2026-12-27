//! RGB to limited-range BT.709 I420 for a machine without a GPU: `rgbToI420` in
//! timelineVideoSource.ts, four pixels at a time. After an edit, rebuild i420SimdWasm.ts with `bun run build:i420`.
//!
//! Every sum is the one the TypeScript tables give. A table entry is `round(value * weight)` with 20
//! fraction bits; here a weight is split into those bits (`hi`) and 11 more (`lo`), so
//! `value * hi + round(value * lo)` is that entry, and no product leaves 32 bits.
#![no_std]
use core::arch::wasm32::*;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    unreachable()
}

const LO_BITS: u32 = 11;

/// One channel's weight in one sum.
#[derive(Clone, Copy)]
struct Weight {
    hi: v128,
    lo: v128,
}

#[inline(always)]
unsafe fn weight(weights: *const i32, index: usize) -> Weight {
    let scaled = *weights.add(index);
    Weight {
        hi: i32x4_splat(scaled >> LO_BITS),
        lo: i32x4_splat(scaled & ((1 << LO_BITS) - 1)),
    }
}

#[inline(always)]
fn term(value: v128, weight: Weight) -> v128 {
    let low = i32x4_add(i32x4_mul(value, weight.lo), i32x4_splat(1 << (LO_BITS - 1)));
    i32x4_add(i32x4_mul(value, weight.hi), i32x4_shr(low, LO_BITS))
}

#[inline(always)]
fn sum(base: v128, channels: [v128; 3], weights: &[Weight; 3]) -> v128 {
    let two = i32x4_add(term(channels[0], weights[0]), term(channels[1], weights[1]));
    i32x4_shr(i32x4_add(i32x4_add(base, two), term(channels[2], weights[2])), 20)
}

#[inline(always)]
fn split(pixels: v128) -> [v128; 3] {
    let byte = i32x4_splat(255);
    [
        v128_and(pixels, byte),
        v128_and(u32x4_shr(pixels, 8), byte),
        v128_and(u32x4_shr(pixels, 16), byte),
    ]
}

/// The four low bytes of four 32-bit lanes.
#[inline(always)]
unsafe fn store4(out: *mut u8, lanes: v128) {
    let bytes = i8x16_shuffle::<0, 4, 8, 12, 0, 4, 8, 12, 0, 4, 8, 12, 0, 4, 8, 12>(lanes, lanes);
    v128_store32_lane::<0>(bytes, out as *mut u32);
}

/// `weights`: Y, Cb and Cr, three each, by the byte they read (low, middle, high), with 31 fraction
/// bits less the 11 of `lo`. `width` is a multiple of 8. `y`, `u`, `v`: the planes, whose rows are
/// `y_stride` and `y_stride / 2` bytes apart.
#[no_mangle]
pub unsafe extern "C" fn convert(
    pixels: *const u32,
    width: usize,
    height: usize,
    weights: *const i32,
    y: *mut u8,
    u: *mut u8,
    v: *mut u8,
    y_stride: usize,
) {
    let of = |at: usize| [weight(weights, at), weight(weights, at + 1), weight(weights, at + 2)];
    let (wy, wcb, wcr) = (of(0), of(3), of(6));
    let half = (1 << 19) + 2;
    let luma = i32x4_splat((16 << 20) + half);
    let chroma = i32x4_splat((128 << 20) + half);
    let mut row = 0;
    while row < height {
        let top = pixels.add(row * width);
        let bottom = top.add(width);
        let y_top = y.add(row * y_stride);
        let y_bottom = y_top.add(y_stride);
        let chroma_at = row / 2 * (y_stride / 2);
        let mut x = 0;
        while x < width {
            let mut totals = [[i32x4_splat(0); 2]; 3];
            let mut side = 0;
            while side < 2 {
                let at = x + side * 4;
                let a = split(v128_load(top.add(at) as *const v128));
                let b = split(v128_load(bottom.add(at) as *const v128));
                store4(y_top.add(at), sum(luma, a, &wy));
                store4(y_bottom.add(at), sum(luma, b, &wy));
                let mut channel = 0;
                while channel < 3 {
                    totals[channel][side] = i32x4_add(a[channel], b[channel]);
                    channel += 1;
                }
                side += 1;
            }
            // Neighbours add up: eight columns become the four 2x2 blocks they belong to.
            let block = |t: [v128; 2]| {
                i32x4_add(
                    i32x4_shuffle::<0, 2, 4, 6>(t[0], t[1]),
                    i32x4_shuffle::<1, 3, 5, 7>(t[0], t[1]),
                )
            };
            let blocks = [block(totals[0]), block(totals[1]), block(totals[2])];
            store4(u.add(chroma_at + x / 2), sum(chroma, blocks, &wcb));
            store4(v.add(chroma_at + x / 2), sum(chroma, blocks, &wcr));
            x += 8;
        }
        row += 2;
    }
}
