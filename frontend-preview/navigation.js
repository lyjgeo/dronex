(()=>{"use strict";
const $=s=>document.querySelector(s),products=()=>window.DRONEX_PRODUCTS||[];
const pages={
drones:["Drones","SHOP AIRCRAFT","Shop enterprise aircraft, complete kits and dock systems.",p=>p[3]==="Drone",["DJI Matrice 5T","DJI Matrice 400","DJI Matrice 4T","DJI Matrice 4TD","DJI Matrice 4E","Autel","FlyCart 100","Inspire 3"]],
batteries:["Batteries & Charging","POWER YOUR FLEET","Choose batteries, charging hubs and battery stations by aircraft platform.",p=>p[3]==="Battery",["M4T / M4E","M4D / M4TD","M400 · TB100 / BS100","M5T","M5TD · Dock 4","Autel EVO MAX 4T V2","FlyCart 100 · DB2212","WB37 · Controller"]],
docks:["Docks","AUTOMATED OPERATIONS","Explore DJI Dock systems, preorder configurations and compatible accessories.",p=>p[3]==="Dock",["DJI Dock 3","DJI Dock 4","M5TD accessories"]],
payloads:["Payloads","IMAGING & SENSING","Compare thermal cameras, LiDAR, mapping cameras, spotlights and speakers.",p=>p[3]==="Payload",["H30T · Thermal camera","Zenmuse L3 · LiDAR","Zenmuse L2 · LiDAR","Zenmuse P1","S1 · Spotlight","V1 · Speaker","LiDAR & mapping","Thermal, lights & speakers"]],
accessories:["Accessories","COMPATIBLE EQUIPMENT","Find controllers, propellers, carrying cases, gimbal connectors, parachutes and onboard computers.",p=>p[3]==="Accessory",["RC Plus 2 · Controller","M4T / M4E · Propellers","M400 · Propellers","M4T / M4E · Case","M4D / M4TD · Case","M400 · Dual gimbal connector","M400 · Third gimbal connector","AP100 · Parachute","Manifold 3 · Onboard computer"]],
mapping:["RTK & Mapping","SURVEYING SYSTEMS","Build a mapping workflow with RTK positioning, LiDAR, photogrammetry cameras and software.",p=>["rtk3","l3","l2","p1","terra"].includes(p[0]),["D-RTK 3","Zenmuse L3","Zenmuse L2","Zenmuse P1","DJI Terra · Software & licenses","Surveying & mapping"]],
solutions:["Solutions","EQUIPMENT FOR YOUR WORK","Explore equipment by mission type: surveying, inspection, public safety, search and rescue, cargo delivery and wildlife conservation.",p=>p[3]==="Drone"||p[3]==="Payload",["Surveying & mapping","Inspection","Public safety","Search & rescue","Cargo delivery · FC100","Wildlife conservation"]],
shield:["DRONEX Care","SERVICE & SUPPORT","A dedicated destination for delivery support, warranty enquiries, repair services and post-purchase assistance.",null,["Delivery protection","Product condition","Warranty & returns","Technical support"]],
guides:["Guides & insights","KNOWLEDGE CENTRE","Practical buying guides, compatibility notes and field workflows for aircraft, payloads and power systems.",null,["Aircraft selection and configuration guides","Battery and charging compatibility","Thermal imaging and inspection workflows","RTK, LiDAR and mapping workflows"]],
warranty:["Warranty & returns","AFTER-SALES SUPPORT","Review the applicable product warranty, arrival-issue process, return conditions and repair options.",null,["Report delivery or arrival issues with order details and supporting photos.","Warranty coverage depends on the product and its listing terms.","Return eligibility depends on product condition, timing and applicable sales terms.","Contact DRONEX support for return or repair instructions."]],
faq:["FAQ","HELP CENTRE","Answers to common questions about product versions, package contents, dispatch, shipping, returns and technical support.",null,["Review the selected product configuration for exact package contents.","Check aircraft compatibility before choosing batteries, chargers, payloads or accessories.","Dispatch timing and stock status are shown on each product listing.","Contact DRONEX with your order reference for order support."]],
technical:["Technical services","ENGINEERING & FIELD SUPPORT","Technical assistance for drone configuration, mapping workflows, payload selection and operational troubleshooting.",null,["Equipment selection and compatibility consultation","Surveying and mapping workflow consultation","Thermal inspection payload selection","System configuration and technical enquiries"]],
business:["Business & government purchasing","FLEET & PROJECT ENQUIRIES","Request equipment recommendations and a formal quotation for multi-unit projects and enterprise deployments.",null,["Share aircraft models, quantities and mission requirements.","Request a formal quotation for a multi-unit equipment package.","Discuss compatible payloads, batteries, charging equipment and accessories.","A DRONEX sales representative can follow up using your contact details."]],
wholesale:["Wholesale","TRADE & RESELLER ENQUIRIES","For resellers and business buyers interested in ongoing supply, volume pricing and product availability.",null,["Share your company and market information.","List product categories and estimated purchase quantities.","Tell us your preferred fulfilment destination and contact method."]],
rewards:["DRONEX Rewards","CUSTOMER BENEFITS","Programme information, eligibility and customer reward enquiries.",null,["Programme details and eligibility information","How qualifying purchases are recognised","How to ask about an existing reward balance","Contact support for account-specific questions"]],
contact:["Contact DRONEX","SALES & CUSTOMER SUPPORT","Contact DRONEX for product selection, compatibility questions, order support, business purchasing and technical enquiries.",null,["Product and configuration questions","Order and delivery support","Business and wholesale enquiries","Technical service requests"]]
};
function keyFor(t){
t=t.toLowerCase().replace(/[→↗⌄]/g,"").replace(/\s+/g," ").trim();
if(t==="drones"||t==="all drones")return"drones";
if(t==="batteries & charging"||t==="all batteries & chargers")return"batteries";
if(t==="docks")return"docks";
if(t==="payloads"||t==="all payloads")return"payloads";
if(t==="accessories"||t==="all accessories")return"accessories";
if(t==="rtk & mapping"||t==="surveying & mapping")return"mapping";
if(t==="solutions")return"solutions";
if(t.includes("care")||t.includes("shield"))return"shield";
if(t.includes("guides"))return"guides";
if(t.includes("warranty")||t.includes("returns"))return"warranty";
if(t==="faq"||t==="support")return"faq";
if(t.includes("technical services"))return"technical";
if(t.includes("business")||t.includes("government purchasing"))return"business";
if(t.includes("wholesale"))return"wholesale";
if(t.includes("rewards"))return"rewards";
if(t.includes("contact"))return"contact";
if(t.includes("m4t / m4e"))return"battery-m4";if(t==="m5t"||t.includes("m5t battery"))return"battery-m5t";if(t.includes("autel evo max 4t v2"))return"battery-autel";if(t.includes("flycart 100")&&t.includes("db2212"))return"battery-fc100";
if(t.includes("m4d / m4td"))return"battery-m4d";
if(t.includes("m400")&&t.includes("tb100"))return"battery-m400";
if(t.includes("wb37"))return"battery-wb37";
if(t.includes("matrice 5t"))return"model-m5t";
if(t.includes("matrice 400"))return"model-m400";
if(t.includes("matrice 4td"))return"model-m4td";
if(t.includes("matrice 4t"))return"model-m4t";
if(t.includes("matrice 4e"))return"model-m4e";
if(t.includes("autel"))return"model-autel";
if(t.includes("flycart"))return"model-fc100";
if(t.includes("inspire"))return"model-inspire3";
if(t.includes("dock 3")||t.includes("dock 4"))return"docks";
if(t.includes("h30t"))return"product-h30t";
if(t.includes("zenmuse l3"))return"product-l3";
if(t.includes("zenmuse l2"))return"product-l2";
if(t.includes("zenmuse p1"))return"product-p1";
if(t.includes("d-rtk 3"))return"product-rtk3";
if(t.includes("rc plus 2"))return"product-rcplus";
if(t.includes("ap100"))return"accessories";
if(t.includes("manifold"))return"accessories";
if(t.includes("inspection"))return"solution-inspection";
if(t.includes("public safety"))return"solution-public-safety";
if(t.includes("search & rescue"))return"solution-search-rescue";
if(t.includes("cargo delivery"))return"solution-cargo";
if(t.includes("wildlife"))return"solution-wildlife";
if(t.includes("thermal")||t.includes("spotlight")||t.includes("speaker"))return"payloads";
if(t.includes("lidar")||t.includes("terra"))return"mapping";
if(t.includes("controller")||t.includes("propeller")||t.includes("case")||t.includes("connector")||t.includes("parachute"))return"accessories";
return"drones";
}
function cards(list){return list.length?list.map(p=>window.DRONEX_CARD(p)).join(""):'<p class="route-empty">No matching items are listed in this preview.</p>'}
function render(k,push){
const main=$("#home");if(!main)return;
if(k==="home"){const host=$("#routePage");if(host)host.remove();Array.from(main.children).forEach(x=>x.hidden=false);return}
let d=pages[k],body="";
if(!d&&(k.startsWith("model-")||k.startsWith("product-"))){const term=k.replace(/^(model|product)-/,"").replace(/-/g," ");const matches=products().filter(p=>(p[0]+" "+p[1]).toLowerCase().includes(term));d=[matches[0]?matches[0][1]:term.toUpperCase(),"PRODUCT & MODEL","Browse matching aircraft and equipment, then open a product to review its configuration.",p=>matches.includes(p),[]];}
if(!d&&k.startsWith("battery-")){const term=k.replace("battery-","").replace(/-/g," ");d=["Batteries & Charging","PLATFORM-SPECIFIC POWER","Browse batteries and charging equipment compatible with this aircraft platform.",p=>p[3]==="Battery"&&((term==="m4"&&/matrice 4|charger4d/i.test(p[0]+" "+p[1]))||(term==="m4d"&&/matrice 4d|4d|4td/i.test(p[0]+" "+p[1]))||(term==="m400"&&/tb100|bs100|matrice 400/i.test(p[0]+" "+p[1]))||(term==="m5t"&&/m5t|matrice 5/i.test(p[0]+" "+p[1]))||(term==="autel"&&/autel/i.test(p[0]+" "+p[1]))||(term==="fc100"&&/db2212|flycart/i.test(p[0]+" "+p[1]))||(term==="wb37"&&/wb37/i.test(p[0]+" "+p[1]))),[]];}
if(!d&&k.startsWith("solution-")){const name=k.replace("solution-","").replace(/-/g," ");d=[name.replace(/\b\w/g,x=>x.toUpperCase()),"MISSION SOLUTIONS","Explore equipment selected for this mission type.",p=>p[3]==="Drone"||p[3]==="Payload",[]];}
if(!d){const q=new URLSearchParams(location.search).get("q")||"";d=["Search products","DRONEX CATALOGUE","Search the product catalogue by model, product name or category.",p=>(p[1]+" "+p[3]+" "+p[4]).toLowerCase().includes(q.toLowerCase()),[]];}
const list=d[3]?products().filter(d[3]):[];
const chips=(d[4]||[]).map(x=>'<a href="?page='+keyFor(x)+'">'+x+' →</a>').join("");
if(d[3])body+='<section class="route-products"><div class="route-section-heading"><h2>Shop '+d[0]+'</h2><span>'+list.length+' products</span></div><div class="product-grid">'+cards(list)+'</div></section>';
if(d[4]&&d[4].length)body='<nav class="route-chip-row">'+chips+'</nav>'+body;
if(k==="search")body='<section class="route-products"><form id="routeSearch" class="route-search"><input id="routeSearchInput" placeholder="Search products"><button class="button dark">Search</button></form><div class="product-grid">'+cards(list)+'</div></section>';
if(!d[3]&&d[4]&&d[4].length)body+='<section class="route-info-grid">'+d[4].map((x,i)=>'<article><span>0'+(i+1)+'</span><p>'+x+'</p></article>').join("")+'</section>';
if(["business","wholesale","contact"].includes(k))body+='<a class="button dark route-cta" href="mailto:sales@dronexchina.com?subject='+encodeURIComponent(d[0])+'">Contact DRONEX →</a>';
let host=$("#routePage");if(!host){host=document.createElement("div");host.id="routePage";main.prepend(host)}
host.innerHTML='<section class="route-hero"><div><span class="kicker">'+d[1]+'</span><h1>'+d[0]+'</h1><p>'+d[2]+'</p></div><div class="route-hero-mark">DRONEX<br><b>MISSION EQUIPMENT</b></div></section>'+body;
Array.from(main.children).forEach(x=>{if(x!==host)x.hidden=true});
document.title=d[0]+" | DRONEX";if(push){const u=new URL(location.href);u.searchParams.set("page",k);history.pushState({page:k},"",u)}
window.scrollTo({top:0,behavior:"instant"});
const f=$("#routeSearch");if(f)f.onsubmit=e=>{e.preventDefault();const u=new URL(location.href);u.searchParams.set("page","search");u.searchParams.set("q",$("#routeSearchInput").value);history.pushState({page:"search"},"",u);render("search",false)};
}
document.addEventListener("click",e=>{const a=e.target.closest(".main-nav a");if(a){e.preventDefault();render(keyFor(a.textContent),true);$("#mainNav").classList.remove("open");return}const brand=e.target.closest(".brand");if(brand){e.preventDefault();const u=new URL(location.href);u.searchParams.delete("page");u.searchParams.delete("q");history.pushState({page:"home"},"",u);render("home",false);window.scrollTo(0,0)}});
window.addEventListener("popstate",()=>render(new URLSearchParams(location.search).get("page")||"home",false));
const initial=new URLSearchParams(location.search).get("page");if(initial)render(initial,false);
})();