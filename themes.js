export const themes = ["terracotta", "midnight", "citrus", "atelier", "neon"];
export function initThemes(select) {
 const root=document.documentElement, key="restoradar:theme";
 let current="terracotta", transition;
 const apply=value=>{current=themes.includes(value)?value:"terracotta";root.dataset.theme=current;select.value=current;document.querySelector('meta[name="theme-color"]').content=getComputedStyle(root).getPropertyValue("--paper").trim();};
 try{apply(localStorage.getItem(key))}catch{apply(current)}
 select.addEventListener("change",()=>{
  const value=select.value;if(!themes.includes(value)||value===current)return;
  const update=()=>{apply(value);try{localStorage.setItem(key,current)}catch{}};
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  transition?.skipTransition();
  if(!reduced&&document.startViewTransition)transition=document.startViewTransition(update);
  else{update();if(!reduced)document.querySelector("main")?.animate([{opacity:.4,transform:"translateY(8px)"},{opacity:1,transform:"none"}],{duration:370,easing:"ease-out"});}
 });
}
