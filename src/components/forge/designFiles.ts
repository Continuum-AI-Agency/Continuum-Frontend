/** Layered Photoshop and Illustrator files and Premiere projects the Forge turns into a template
 * (the Backend's design import reads exactly these): every layer comes in, text stays live. Its own
 * module so the Library can ask without pulling in the Forge drop zone. */
export const FORGE_DESIGN_EXTENSIONS = ['.psd', '.psb', '.ai', '.prproj'];

export const isForgeDesignFile = (name: string) =>
  FORGE_DESIGN_EXTENSIONS.includes(name.slice(name.lastIndexOf('.')).toLowerCase());
