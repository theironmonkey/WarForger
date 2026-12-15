(()=>{
 const frame=document.querySelector('#reference iframe'),wide=document.querySelector('#wide');
 const buttons=document.querySelectorAll('#modes [data-mode]');
 const printButton=document.querySelector("#print-reference");
 printButton.onclick=()=>frame.contentWindow.print();
 function expand(on){
   document.body.classList.toggle('expanded',on);
   wide.textContent=on?'Collapse':'Expand';
   wide.setAttribute('aria-pressed',String(on));
 }
 function show(mode){
   const classic=mode==='classic';
   if(classic) expand(false);
   document.querySelector('#classic').hidden=!classic;
   document.querySelector('#reference').hidden=wide.hidden=printButton.hidden=classic;
   buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 }
 function sync(){
   if(!document.querySelector('#reference').hidden)
     show(frame.contentWindow.location.hash.startsWith("#/search")?"search":frame.contentWindow.location.hash.startsWith("#/warbandBuilder")?"builder":"home");
 }
 buttons.forEach(b=>b.onclick=()=>{
   const mode=b.dataset.mode;
   show(mode);
   if(mode==='classic')return;
   const dest=mode==='search'?'#/search/':'#/warbandBuilder';
   if(!frame.contentWindow.location.hash.startsWith(dest.split('?')[0]))
     frame.contentWindow.location.hash=dest;
 });
 wide.onclick=()=>expand(!document.body.classList.contains('expanded'));
 function escape(e){if(e.key==='Escape')expand(false)}
 document.addEventListener('keydown',escape);
 function connect(){
   frame.contentWindow.addEventListener('hashchange',sync);
   frame.contentWindow.addEventListener('keydown',escape);
   sync();
 }
 frame.addEventListener('load',connect);
 connect();
})();
