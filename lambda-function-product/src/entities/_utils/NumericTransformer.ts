// Ensures numeric DB columns come back as numbers (not strings)
export const NumericTransformer = {
    to: (value?: number | null) => value,
    from: (value: any) => (value === null || value === undefined ? null : Number(value)),
  };
  