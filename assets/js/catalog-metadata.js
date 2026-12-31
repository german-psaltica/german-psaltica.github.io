/* Calendar matching only; not a full Typikon or daily service generator. */
(function (root) {
  "use strict";
  function gregorianJdn(y,m,d) {
    var a=Math.floor((14-m)/12), yy=y+4800-a, mm=m+12*a-3;
    return d+Math.floor((153*mm+2)/5)+365*yy+Math.floor(yy/4)-Math.floor(yy/100)+Math.floor(yy/400)-32045;
  }
  function julianJdn(y,m,d) {
    var a=Math.floor((14-m)/12), yy=y+4800-a, mm=m+12*a-3;
    return d+Math.floor((153*mm+2)/5)+365*yy+Math.floor(yy/4)-32083;
  }
  function julianDate(jdn) {
    var c=jdn+32082, d=Math.floor((4*c+3)/1461), e=c-Math.floor(1461*d/4), m=Math.floor((5*e+2)/153);
    return { year:d-4800+Math.floor(m/10),month:m+3-12*Math.floor(m/10),day:e-Math.floor((153*m+2)/5)+1 };
  }
  function orthodoxPaschaJdn(y) {
    var a=y%4,b=y%7,c=y%19,d=(19*c+15)%30,e=(2*a+4*b-d+34)%7;
    return julianJdn(y,Math.floor((d+e+114)/31),((d+e+114)%31)+1);
  }
  function pad(n){return String(n).padStart(2,"0");}
  function matchesDate(meta, iso, calendar) {
    if (!iso) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    var parts=iso.split("-").map(Number), y=parts[0],m=parts[1],d=parts[2];
    if(y<1900||y>2799||m<1||m>12||d<1||d>31)return false;
    if(meta.calendar_usage && meta.calendar_usage!=="both" && meta.calendar_usage!==calendar) return false;
    var j=gregorianJdn(y,m,d);
    if(meta.occasion_types==="fixed"){
      var date=calendar==="old"?julianDate(j):{month:m,day:d};
      return meta.fixed_date===pad(date.month)+"-"+pad(date.day);
    }
    if(meta.occasion_types==="pascha"&&Number.isInteger(meta.pascha_offset))return j-orthodoxPaschaJdn(y)===meta.pascha_offset;
    if(meta.occasion_types==="weekly"&&Number.isInteger(meta.weekday))return (j%7)+1===meta.weekday;
    return false;
  }
  function matches(meta, key, selection){
    if(!selection)return true;
    if(key==="recordings") return selection==="yes"?!!(meta.recordings||[]).length:!(meta.recordings||[]).length;
    var value=meta[key];
    if(selection==="unknown")return value==null||value===""||(Array.isArray(value)&&value.length===0);
    return Array.isArray(value)?value.map(String).includes(selection):String(value||"")===selection;
  }
  var api={matchesDate:matchesDate,matches:matches,gregorianJdn:gregorianJdn,julianDate:julianDate,orthodoxPaschaJdn:orthodoxPaschaJdn};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.GPCatalogMetadata=api;
})(typeof window!=="undefined"?window:this);
