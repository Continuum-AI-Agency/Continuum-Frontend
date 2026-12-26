import { z } from 'zod';

// All coordinates are percentages of the original image. Resizing the project or using
// a proxy never changes the sampled region. Stamps always read the original, in order.
const percent = z.number().min(0).max(100);
const center = { x: percent, y: percent };
export const layerDetailsSchema = z
  .object({
    mask: z
      .object({
        ...center,
        shape: z.enum(['ellipse', 'rectangle']),
        width: percent.min(1),
        height: percent.min(1),
      })
      .strict()
      .optional(),
    stamps: z
      .array(
        z
          .object({
            ...center,
            fromX: percent,
            fromY: percent,
            radius: z.number().min(0.1).max(50),
          })
          .strict(),
      )
      .max(64)
      .optional(),
    text: z
      .object({
        ...center,
        content: z
          .string()
          .max(500)
          .refine((s) => !/[\u0000-\u001f]/.test(s)),
        family: z.enum(['sans-serif', 'serif', 'monospace']),
        bold: z.boolean(),
        size: percent.min(1),
        color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
        textOnly: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type LayerDetails = z.infer<typeof layerDetailsSchema>;

export function layerDetailGeometry(input: LayerDetails, width: number, height: number) {
  const { mask, stamps, text } = layerDetailsSchema.parse(input);
  const x = (v: number) => (width * v) / 100;
  const y = (v: number) => (height * v) / 100;
  return {
    mask: mask && {
      shape: mask.shape,
      x: x(mask.x),
      y: y(mask.y),
      rx: x(mask.width) / 2,
      ry: y(mask.height) / 2,
    },
    stamps: (stamps ?? []).map((s) => ({
      x: x(s.x),
      y: y(s.y),
      r: (Math.min(width, height) * s.radius) / 100,
      dx: x(s.x - s.fromX),
      dy: y(s.y - s.fromY),
    })),
    text: text && { ...text, x: x(text.x), y: y(text.y), size: y(text.size) },
  };
}
