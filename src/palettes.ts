export const PALETTES = {
  ultraviolet: {
    label: "紫蓝",
    colors: ["#000000", "#0d0b1a", "#2f2b45", "#46425c", "#4642b7", "#7b77a1", "#b9b5cf", "#d0cce6", "#fefeff"],
    tuning: { exposure: 16, contrast: 78, threshold: 62, grain: 72, edge: 58, blur: 0 },
  },
  coldblue: {
    label: "蓝白",
    colors: ["#000000", "#1b3244", "#2c4251", "#2c42ac", "#2c9dac", "#56c6d5", "#b1c6d5", "#dfecff", "#ffffff"],
    tuning: { exposure: 27, contrast: 72, threshold: 58, grain: 82, edge: 60, blur: 0 },
  },
  violet: {
    label: "深紫",
    colors: ["#000000", "#090712", "#211d32", "#38334d", "#403790", "#70688d", "#a49db7", "#d4cce4"],
    tuning: { exposure: 7, contrast: 86, threshold: 72, grain: 75, edge: 65, blur: 0 },
  },
  lavender: {
    label: "淡紫",
    colors: ["#000000", "#24182d", "#40304a", "#927da5", "#c2aed0", "#d9c2e6", "#e5d4ee", "#f5e6ff", "#fffaff"],
    tuning: { exposure: 40, contrast: 56, threshold: 45, grain: 88, edge: 40, blur: 0 },
  },
  amber: {
    label: "棕金",
    colors: ["#000000", "#281800", "#3a2a12", "#4c2e1c", "#785f37", "#97875f", "#af8b52", "#e3d4bb", "#fff8ea"],
    tuning: { exposure: 18, contrast: 76, threshold: 57, grain: 72, edge: 60, blur: 0 },
  },
  sepia: {
    label: "暖褐",
    colors: ["#000000", "#140b05", "#534430", "#8b6a48", "#ae6b30", "#ca884d", "#cabba8", "#e7d8c4", "#fff8ea"],
    tuning: { exposure: 21, contrast: 66, threshold: 52, grain: 70, edge: 50, blur: 0 },
  },
  amberBlur: {
    label: "暖金",
    colors: ["#000000", "#0b0502", "#4c2e1c", "#7d3f24", "#af2e1c", "#e3c5b3", "#fff7f2"],
    tuning: { exposure: 24, contrast: 68, threshold: 47, grain: 36, edge: 24, blur: 5 },
  },
  olive: {
    label: "黄绿",
    colors: ["#000000", "#191c10", "#4e5330", "#74794a", "#a9ae30", "#c5ca4d", "#c5caa8", "#e2e7c4"],
    tuning: { exposure: 14, contrast: 84, threshold: 67, grain: 78, edge: 64, blur: 0 },
  },
  corridor: {
    label: "冷绿",
    colors: ["#000000", "#15250e", "#192518", "#2b3023", "#3b4536", "#7e8978", "#b5b9ac", "#c5cfc0", "#f2f2f2"],
    tuning: { exposure: 13, contrast: 88, threshold: 70, grain: 66, edge: 69, blur: 0 },
  },
  cyan: {
    label: "青蓝",
    colors: ["#000000", "#102628", "#2e4545", "#455d5d", "#6b8888", "#bad1d1", "#d1e8e8", "#f2ffff"],
    tuning: { exposure: 12, contrast: 84, threshold: 66, grain: 74, edge: 70, blur: 0 },
  },
  pink: {
    label: "粉紫",
    colors: ["#000000", "#130115", "#2c192f", "#4d2e3a", "#754159", "#b46da7", "#e5d0e8", "#ffe9f1"],
    tuning: { exposure: 16, contrast: 80, threshold: 62, grain: 78, edge: 58, blur: 0 },
  },
  iceRose: {
    label: "玫红",
    colors: ["#000000", "#1e1518", "#4a3032", "#9b6670", "#e39aa4", "#e6c2c5", "#eed4d5", "#ffe6e9", "#fff8fa"],
    tuning: { exposure: 38, contrast: 60, threshold: 49, grain: 86, edge: 40, blur: 0 },
  },
  alert: {
    label: "红色",
    colors: ["#000000", "#2a0303", "#7d0907", "#d51409", "#e62419", "#f7393b", "#ffcdc8", "#ffe4e1", "#ffffff"],
    tuning: { exposure: 6, contrast: 96, threshold: 80, grain: 58, edge: 78, blur: 0 },
  },
  sunset: {
    label: "橙红",
    colors: ["#000000", "#2a2024", "#49373b", "#6f2630", "#a63718", "#c1423e", "#d9493c", "#eaa866", "#fff0c8"],
    tuning: { exposure: 12, contrast: 82, threshold: 61, grain: 55, edge: 56, blur: 0 },
  },
  skygray: {
    label: "灰白",
    colors: ["#000000", "#101010", "#1f1f1f", "#56565b", "#8c8d93", "#c9c9c9", "#e0e0e0", "#ffffff"],
    tuning: { exposure: 28, contrast: 62, threshold: 54, grain: 72, edge: 46, blur: 0 },
  },
  mono: {
    label: "黑白",
    colors: ["#000000", "#101010", "#1f1f1f", "#484848", "#747474", "#a8a8a8", "#d4d4d4", "#ededed", "#ffffff"],
    tuning: { exposure: 19, contrast: 90, threshold: 74, grain: 75, edge: 73, blur: 0 },
  },
  pulse: {
    label: "白色",
    colors: ["#000000", "#030303", "#121212", "#4a4a4a", "#9d9d9d", "#ededed", "#ffffff"],
    tuning: { exposure: 41, contrast: 100, threshold: 92, grain: 80, edge: 88, blur: 0 },
  },
} as const;

export type PaletteName = keyof typeof PALETTES;
