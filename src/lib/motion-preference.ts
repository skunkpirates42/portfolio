const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export const reducedMotion = matchMedia(REDUCED_MOTION);

// a separate query, because reading .matches in an animation loop can swallow that query's change event
const unreadQuery = matchMedia(REDUCED_MOTION);
export const onMotionPreferenceChange = (respond: () => void) => unreadQuery.addEventListener("change", respond);
