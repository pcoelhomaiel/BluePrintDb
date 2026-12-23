import { webFiles } from './web';

/**
 * Everything the editor needs from the place it runs in. Each method returns null when the user cancels
 * and throws when something goes wrong.
 */
export interface Files {
  /** Ask for a diagram file and read it. */
  open(): Promise<{ name: string; text: string } | null>;
  /** Ask where to put a finished file, whether a diagram or an image, and write it there. */
  exportFile(data: Blob, suggestedName: string): Promise<{ name: string } | null>;
}

/** The desktop build will choose its own implementation here. */
export const files: Files = webFiles;
