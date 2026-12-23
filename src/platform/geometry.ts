export const motorEnvelope: Record<string, [number, number]> = {};
export const enclosedRadius: Record<string, number> = {};
export const batteryDimensions: Record<string, number[]> = {};
export const bodyOffset: (model: string) => number = () => 3;
export const raisedCamera: (model: string) => boolean = () => false;
export const cameraDrag: (model: string) => number = () => 0.0013;
export const diskHalfHeight: (model: string) => number = () => 0.002;
export const footHeight: (model: string) => number = () => 0.008;
