export const track: (
  event: { event: "feature_used"; feature: string } | { event: "app_error"; stage: string },
) => void = () => {};
export const alignmentHint = "Check alignment before saving.";
