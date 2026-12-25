// Runs before first paint, so the page never shows underneath before the intro starts.
export const INTRO_SCRIPT = `try{if(location.pathname==="/"&&!sessionStorage.getItem("orbit-intro-seen")&&!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.dataset.intro="";sessionStorage.setItem("orbit-intro-seen","1")}catch(e){}`;
