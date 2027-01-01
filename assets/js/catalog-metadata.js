/* Recurring liturgical classifications, not a calendar-year calculation. */
(function (root) {
  "use strict";
  function monthDays(month) {
    return [31,29,31,30,31,30,31,31,30,31,30,31][Number(month)-1] || 31;
  }
  function parseDate(value) {
    // Older links may contain YYYY-MM-DD. Interpret only month and day.
    var match = /^(?:\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(value || "");
    if (!match || Number(match[2]) > monthDays(match[1])) return null;
    return {month:match[1],day:match[2]};
  }
  function matchesDate(meta, month, day) {
    if (!month && !day) return true;
    if (meta.occasion_types !== "fixed") return false;
    var fixed = parseDate(meta.fixed_date);
    return !!fixed && (!month || fixed.month === month) && (!day || fixed.day === day);
  }
  function matchesCalendar(meta, selection) {
    if (!selection) return true;
    if (selection === "unknown") return !meta.calendar_usage;
    if (selection === "both") return meta.calendar_usage === "both";
    return meta.calendar_usage === selection || meta.calendar_usage === "both";
  }
  function paschaLabel(offset) {
    var labels = {"-48":"Reiner Montag", "-8":"Lazarussamstag", "-7":"Palmsonntag", "-3":"Gründonnerstag", "-2":"Karfreitag", "-1":"Karsamstag", "0":"Pascha", "39":"Christi Himmelfahrt", "49":"Pfingsten", "56":"Allerheiligensonntag"};
    return labels[offset] || Math.abs(offset) + (Math.abs(offset) === 1 ? " Tag" : " Tage") + (offset < 0 ? " vor Pascha" : " nach Pascha");
  }
  function matches(meta, key, selection){
    if(!selection)return true;
    if(key==="recordings") return selection==="yes"?!!(meta.recordings||[]).length:!(meta.recordings||[]).length;
    var value=meta[key];
    if(selection==="unknown")return value==null||value===""||(Array.isArray(value)&&value.length===0);
    return Array.isArray(value)?value.map(String).includes(selection):String(value==null?"":value)===selection;
  }
  var api={matchesDate:matchesDate,matchesCalendar:matchesCalendar,parseDate:parseDate,monthDays:monthDays,paschaLabel:paschaLabel,matches:matches};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.GPCatalogMetadata=api;
})(typeof window!=="undefined"?window:this);
