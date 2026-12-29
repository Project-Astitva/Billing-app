/** GST rates offered in forms. Any other rate (0–100, 2 decimals) can still be typed. */
export const COMMON_GST_RATES = ["0", "0.25", "3", "5", "12", "18", "28", "40"] as const;

/** Our usual HSN/SAC code. A GST bill line saved without one gets this; it can be changed per line. */
export const DEFAULT_HSN_SAC = "998361";
