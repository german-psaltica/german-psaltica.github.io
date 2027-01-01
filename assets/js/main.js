/* German Psaltica — theme, catalog filtering and small conveniences. */
(function () {
  "use strict";

  var root = document.documentElement;

  /* ---------------------------------------------------------------------
     Theme
     --------------------------------------------------------------------- */

  var themeToggle = document.getElementById("theme-toggle");
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      var next = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      try {
        localStorage.setItem("psaltica-theme", next);
      } catch (error) {}
    });
  }

  /* ---------------------------------------------------------------------
     Mobile menu
     --------------------------------------------------------------------- */

  var siteMenu = document.querySelector(".site-menu");
  if (siteMenu) {
    siteMenu.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        siteMenu.open = false;
      });
    });

    document.addEventListener("click", function (event) {
      if (siteMenu.open && !siteMenu.contains(event.target)) {
        siteMenu.open = false;
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && siteMenu.open) {
        siteMenu.open = false;
        var toggle = siteMenu.querySelector("summary");
        if (toggle) {
          toggle.focus();
        }
      }
    });
  }

  /* ---------------------------------------------------------------------
     Copy page link
     --------------------------------------------------------------------- */

  document.querySelectorAll("[data-copy-link]").forEach(function (button) {
    button.addEventListener("click", function () {
      var original = button.innerHTML;
      var markCopied = function () {
        button.classList.add("is-copied");
        button.textContent = "Link kopiert";
        window.setTimeout(function () {
          button.classList.remove("is-copied");
          button.innerHTML = original;
        }, 1800);
      };

      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(window.location.href).then(markCopied, function () {
          window.prompt("Link kopieren:", window.location.href);
        });
      } else {
        window.prompt("Link kopieren:", window.location.href);
      }
    });
  });

  /* ---------------------------------------------------------------------
     Library catalog
     --------------------------------------------------------------------- */

  var grid = document.getElementById("library-grid");
  if (!grid) {
    return;
  }

  var cards = Array.prototype.slice.call(grid.querySelectorAll(".doc-card"));
  var metadataAPI = window.GPCatalogMetadata;
  var metadataFilters = Array.prototype.slice.call(document.querySelectorAll("[data-meta-filter]"));
  var calendarInput = document.getElementById("filter-calendar");
  var dayInput = document.getElementById("filter-liturgical-day");
  var monthInput = document.getElementById("filter-liturgical-month");
  var advanced = document.getElementById("catalog-facets");
  var cardMetadata = new Map(cards.map(function(card){
    try {return [card,JSON.parse(card.dataset.meta || "{}") || {}];}
    catch (_) {return [card,{}];}
  }));

  var searchInput = document.getElementById("library-search");
  var categorySelect = document.getElementById("filter-category");
  var modeSelect = document.getElementById("filter-mode");
  var sortSelect = document.getElementById("filter-sort");
  var archiveInput = document.getElementById("filter-archive");
  var resetButton = document.getElementById("library-reset");
  var emptyResetButton = document.getElementById("library-empty-reset");
  var countOutput = document.getElementById("library-count");
  var emptyState = document.getElementById("library-empty");
  var summary = document.getElementById("library-filter-summary");
  if (!searchInput || !categorySelect || !modeSelect || !sortSelect || !archiveInput) {
    return;
  }

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/ß/g, "ss")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function selectedLabel(select) {
    if (!select.value) {
      return "";
    }
    var option = select.options[select.selectedIndex];
    return option ? option.textContent.trim() : "";
  }

  var params = new URLSearchParams(window.location.search);
  var state = {
    q: params.get("q") || "",
    category: params.get("category") || "",
    mode: params.get("mode") || "",
    sort: params.get("sort") || "title",
    archive: params.get("archive") === "1",
    section: params.get("section") || "",
    sectionName: params.get("sectionName") || ""
  };

  searchInput.value = state.q;
  if (Array.prototype.some.call(categorySelect.options, function (option) { return option.value === state.category; })) {
    categorySelect.value = state.category;
  }
  if (Array.prototype.some.call(modeSelect.options, function (option) { return option.value === state.mode; })) {
    modeSelect.value = state.mode;
  }
  if (Array.prototype.some.call(sortSelect.options, function (option) { return option.value === state.sort; })) {
    sortSelect.value = state.sort;
  }
  archiveInput.checked = state.archive;
  // Populate named occasions and Pascha-relative dates from the available metadata.
  metadataFilters.forEach(function(select){
    var key = select.dataset.metaFilter;
    if (key !== "feast" && key !== "pascha_offset") return;
    var values = Array.from(new Set(Array.from(cardMetadata.values()).map(function(meta){return meta[key];}).filter(function(value){return key === "pascha_offset" ? Number.isInteger(value) : typeof value === "string" && value.trim();})));
    values.sort(key === "pascha_offset" ? function(a,b){return a-b;} : function(a,b){return a.localeCompare(b,"de");});
    values.forEach(function(value){select.add(new Option(key==="pascha_offset" && metadataAPI ? metadataAPI.paschaLabel(value) : value, String(value)));});
    if (!values.length) {select.options[0].textContent = "Keine Angaben";select.disabled = true;}
  });
  function setSelect(select, value) {
    if (!select) return;
    select.value = Array.from(select.options).some(function(o){return o.value===value;}) ? value : "";
  }
  function updateDays() {
    if (!dayInput || !monthInput || !metadataAPI) return;
    var max = metadataAPI.monthDays(monthInput.value);
    Array.from(dayInput.options).forEach(function(option){option.disabled = !!option.value && Number(option.value) > max;});
    if (Number(dayInput.value) > max) dayInput.value = "";
  }
  function loadFacets(queryParams) {
    metadataFilters.forEach(function(select){
      setSelect(select, queryParams.get(select.dataset.metaFilter) || "");
      if(select.value && advanced)advanced.open=true;
    });
    setSelect(calendarInput, queryParams.get("calendar") || "");
    var oldDate = metadataAPI && metadataAPI.parseDate(queryParams.get("date"));
    setSelect(monthInput, queryParams.get("month") || (oldDate && oldDate.month) || "");
    setSelect(dayInput, queryParams.get("day") || (oldDate && oldDate.day) || "");
    updateDays();
    if (advanced && ((calendarInput && calendarInput.value) || (dayInput && dayInput.value) || (monthInput && monthInput.value))) advanced.open = true;
  }
  loadFacets(params);


  function currentQuery() {
    return normalize(searchInput.value);
  }

  function apply(updateUrl) {
    var query = currentQuery();
    var tokens = query ? query.split(/\s+/).filter(Boolean) : [];
    var category = categorySelect.value;
    var mode = modeSelect.value;
    var archive = archiveInput.checked;
    var sort = sortSelect.value;
    var archiveContext = category === "99_Archiv" || state.section.indexOf("99_Archiv") === 0;
    var sectionPrefix = state.section ? state.section + "/" : "";
    var visibleCount = 0;

    cards.forEach(function (card) {
      var cardSearch = card.dataset.search || "";
      var cardCategory = card.dataset.category || "";
      var cardMode = card.dataset.mode || "";
      var cardSection = card.dataset.section || "";
      var isArchive = card.dataset.archive === "true";

      var searchOk = tokens.every(function (token) {
        return cardSearch.indexOf(token) !== -1;
      });
      var categoryOk = !category || cardCategory === category;
      var meta = cardMetadata.get(card) || {};
      var modes = Array.isArray(meta.modes) ? meta.modes.map(String) : (cardMode ? [cardMode] : []);
      var modeOk = !mode || (mode === "none" ? modes.length===0 : modes.includes(mode));
      var metaOk = !metadataAPI || metadataFilters.every(function(select){return metadataAPI.matches(meta, select.dataset.metaFilter, select.value);});
      var dateOk = !metadataAPI || metadataAPI.matchesDate(meta,monthInput ? monthInput.value : "",dayInput ? dayInput.value : "") && metadataAPI.matchesCalendar(meta,calendarInput ? calendarInput.value : "");
      var sectionOk = !state.section || cardSection === state.section || cardSection.indexOf(sectionPrefix) === 0;
      var archiveOk = archive || !isArchive || archiveContext;
      var visible = searchOk && categoryOk && modeOk && sectionOk && archiveOk && metaOk && dateOk;

      card.hidden = !visible;
      if (visible) {
        visibleCount += 1;
      }
    });

    if (countOutput) {
      countOutput.textContent = visibleCount === cards.length
        ? cards.length + (cards.length === 1 ? " Note" : " Noten")
        : visibleCount + " von " + cards.length + " Noten";
    }

    if (emptyState) {
      emptyState.hidden = visibleCount !== 0;
    }

    var activeParts = [];
    if (searchInput.value.trim()) {
      activeParts.push("Suche: „" + searchInput.value.trim() + "“");
    }
    var categoryLabel = selectedLabel(categorySelect);
    if (categoryLabel && !state.sectionName) {
      activeParts.push("Bereich: " + categoryLabel);
    }
    var modeLabel = selectedLabel(modeSelect);
    if (modeLabel) {
      activeParts.push("Modus: " + modeLabel);
    }
    metadataFilters.forEach(function(select){if(select.value)activeParts.push((select.getAttribute("aria-label") || select.parentElement.querySelector("span").textContent) + ": " + selectedLabel(select));});
    var dayLabel = dayInput ? selectedLabel(dayInput) : "";
    var monthLabel = monthInput ? selectedLabel(monthInput) : "";
    if(dayLabel || monthLabel)activeParts.push("Liturgisches Datum: "+[dayLabel,monthLabel].filter(Boolean).join(" "));
    if(calendarInput && calendarInput.value)activeParts.push("Kalender: "+selectedLabel(calendarInput));
    if (state.sectionName) {
      activeParts.push("Bereich: " + state.sectionName);
    }
    if (archive) {
      activeParts.push("Archiv einbezogen");
    }
    if (summary) {
      summary.hidden = activeParts.length === 0;
      summary.textContent = activeParts.join(" · ");
    }
    if (resetButton) {
      resetButton.hidden = activeParts.length === 0;
    }

    var comparator = function (a, b) {
      var titleA = (a.dataset.title || "").toLocaleLowerCase("de");
      var titleB = (b.dataset.title || "").toLocaleLowerCase("de");
      var byTitle = titleA.localeCompare(titleB, "de", { numeric: true, sensitivity: "base" });
      if (sort === "newest" || sort === "oldest") {
        var createdA = a.dataset.created || "";
        var createdB = b.dataset.created || "";
        if (createdA !== createdB) {
          return sort === "newest" ? createdB.localeCompare(createdA) : createdA.localeCompare(createdB);
        }
        return byTitle;
      }
      if (sort === "pages") {
        var pagesA = parseInt(a.dataset.pages || "0", 10);
        var pagesB = parseInt(b.dataset.pages || "0", 10);
        if (pagesA !== pagesB) {
          return pagesB - pagesA;
        }
        return byTitle;
      }
      if (sort === "size") {
        var sizeA = parseInt(a.dataset.size || "0", 10);
        var sizeB = parseInt(b.dataset.size || "0", 10);
        if (sizeA !== sizeB) {
          return sizeB - sizeA;
        }
        return byTitle;
      }
      return byTitle;
    };

    cards.slice().sort(comparator).forEach(function (card) {
      grid.appendChild(card);
    });

    if (updateUrl) {
      var next = new URLSearchParams();
      if (searchInput.value.trim()) {
        next.set("q", searchInput.value.trim());
      }
      if (category) {
        next.set("category", category);
      }
      if (mode) {
        next.set("mode", mode);
      }
      if (sort !== "title") {
        next.set("sort", sort);
      }
      if (archive) {
        next.set("archive", "1");
      }
      if (state.section) {
        next.set("section", state.section);
      }
      if (state.sectionName) {
        next.set("sectionName", state.sectionName);
      }
      metadataFilters.forEach(function(select){if(select.value)next.set(select.dataset.metaFilter,select.value);});
      if(dayInput && dayInput.value)next.set("day",dayInput.value);
      if(monthInput && monthInput.value)next.set("month",monthInput.value);
      if(calendarInput && calendarInput.value)next.set("calendar",calendarInput.value);
      var queryString = next.toString();
      var nextUrl = window.location.pathname + (queryString ? "?" + queryString : "") + window.location.hash;
      window.history.replaceState(null, "", nextUrl);
    }
  }

  var searchTimer;
  searchInput.addEventListener("input", function () {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(function () {
      apply(true);
    }, 120);
  });

  categorySelect.addEventListener("change", function () {
    if (!categorySelect.value || (state.section && state.section.indexOf(categorySelect.value) !== 0)) {
      state.section = "";
      state.sectionName = "";
    }
    apply(true);
  });

  modeSelect.addEventListener("change", function () {
    apply(true);
  });

  sortSelect.addEventListener("change", function () {
    apply(true);
  });

  archiveInput.addEventListener("change", function () {
    apply(true);
  });

  metadataFilters.forEach(function(select){select.addEventListener("change",function(){apply(true);});});
  if(dayInput)dayInput.addEventListener("change",function(){apply(true);});
  if(monthInput)monthInput.addEventListener("change",function(){updateDays();apply(true);});
  if(calendarInput)calendarInput.addEventListener("change",function(){apply(true);});
  function resetFilters() {
    searchInput.value = "";
    categorySelect.value = "";
    modeSelect.value = "";
    sortSelect.value = "title";
    archiveInput.checked = false;
    metadataFilters.forEach(function(select){select.value="";});
    if(dayInput)dayInput.value="";
    if(monthInput)monthInput.value="";
    if(calendarInput)calendarInput.value="";
    updateDays();
    state.section = "";
    state.sectionName = "";
    apply(true);
    searchInput.focus();
  }

  if (resetButton) {
    resetButton.addEventListener("click", resetFilters);
  }
  if (emptyResetButton) {
    emptyResetButton.addEventListener("click", resetFilters);
  }

  document.addEventListener("keydown", function (event) {
    var target = event.target;
    var tag = target && target.tagName ? target.tagName.toLowerCase() : "";
    var typing = tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable);

    if (event.key === "/" && !typing) {
      event.preventDefault();
      searchInput.focus();
    }

    if (event.key === "Escape" && document.activeElement === searchInput) {
      searchInput.value = "";
      apply(true);
    }
  });

  window.addEventListener("popstate", function () {
    var nextParams = new URLSearchParams(window.location.search);
    state.q = nextParams.get("q") || "";
    state.category = nextParams.get("category") || "";
    state.mode = nextParams.get("mode") || "";
    state.sort = nextParams.get("sort") || "title";
    state.archive = nextParams.get("archive") === "1";
    state.section = nextParams.get("section") || "";
    state.sectionName = nextParams.get("sectionName") || "";
    searchInput.value = state.q;
    categorySelect.value = state.category;
    modeSelect.value = state.mode;
    sortSelect.value = state.sort;
    archiveInput.checked = state.archive;
    loadFacets(nextParams);

    apply(false);
  });

  apply(false);
})();
