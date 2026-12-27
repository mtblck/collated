/**
 * The time every file in a ZIP Collated writes (.docx, .xlsx, pages as
 * images) carries: fixed, so a saved file says nothing of when it was made,
 * as the PDF's dates carry no time of day. ZIP times can't be before 1980.
 */
export const ZIP_TIME = new Date(1980, 0, 1, 12)
