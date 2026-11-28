/**
 * The downloadable CV. Kept in its own small file so the admin API can use the
 * path without loading the whole portfolio. Replace the PDF from /dashboard.
 */
import type { CvInfo } from '../types/portfolio';

export const cv: CvInfo = {
  /** File inside /public. Download buttons hide automatically if it is missing. */
  path: '/documents/cv.pdf',
  downloadName: 'CV-Teuku-Muhammad-Rafli-Rashadifa.pdf',
};
