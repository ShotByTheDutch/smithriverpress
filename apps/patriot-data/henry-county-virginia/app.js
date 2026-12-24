(function () {
  "use strict";

  var PAGE_SIZE = 20;

  // ---------------------------------------------------------------
  // Group records that share a name
  // ---------------------------------------------------------------
  // Display only: data.js is never changed, and grouping does NOT mean the
  // records describe the same person. Records group when the last name, the
  // first name and any Jr./Sr. match. Only these clerk abbreviations are
  // treated as the full name; different spellings stay separate.
  var ABBREVIATIONS = {
    "wm.": "william", "willm": "william", "jno.": "john", "thos.": "thomas",
    "benja.": "benjamin", "chs.": "charles", "geo.": "george", "jos.": "joseph",
    "jona.": "jonathan", "rd.": "richard", "robt.": "robert",
    "sam'l": "samuel", "sam.": "samuel", "mich'l": "michael"
  };

  function nameKey(r) {
    var first = r.first.trim().toLowerCase();
    if (!first) return "record-" + r.id; // no first name: never group
    var generation = /^(Jr|Sr)\./.test(r.prefix) ? r.prefix : "";
    return [r.last.trim().toLowerCase(), ABBREVIATIONS[first] || first, generation].join("|");
  }

  function buildPeople(records) {
    var byKey = new Map();
    records.forEach(function (r) {
      var key = nameKey(r);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(r);
    });

    return Array.from(byKey.values()).map(function (group) {
      group.sort(function (a, b) {
        return a.source.localeCompare(b.source) || a.id - b.id;
      });
      // Head the row with the spelled-out first name if any record has one.
      var lead = group.find(function (r) {
        return !ABBREVIATIONS[r.first.trim().toLowerCase()];
      }) || group[0];
      var tags = [];
      group.forEach(function (r) {
        r.tags.forEach(function (t) { if (tags.indexOf(t) === -1) tags.push(t); });
      });
      return {
        id: group[0].id,
        first: lead.first,
        last: lead.last,
        prefix: lead.prefix,
        tags: tags,
        source: group[0].source,
        records: group
      };
    });
  }

  var PEOPLE = buildPeople(PATRIOTS);

  function hasNote(r) {
    return !!(r.doss_notes && r.doss_notes.trim());
  }

  function unique(values) {
    return values.filter(function (v, i) { return values.indexOf(v) === i; });
  }

  // ---------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------
  var tabBrowse = document.getElementById("tab-browse");
  var tabSearch = document.getElementById("tab-search");
  var panelBrowse = document.getElementById("panel-browse");
  var panelSearch = document.getElementById("panel-search");

  function activateTab(name) {
    var browseActive = name === "browse";
    tabBrowse.setAttribute("aria-selected", String(browseActive));
    tabSearch.setAttribute("aria-selected", String(!browseActive));
    panelBrowse.classList.toggle("is-hidden", !browseActive);
    panelSearch.classList.toggle("is-hidden", browseActive);
  }

  tabBrowse.addEventListener("click", function () { activateTab("browse"); });
  tabSearch.addEventListener("click", function () {
    activateTab("search");
    document.getElementById("q-first").focus();
  });

  // ---------------------------------------------------------------
  // Populate service-type dropdown from data.js
  // ---------------------------------------------------------------
  var typeSelect = document.getElementById("q-type");
  SERVICE_TYPES.forEach(function (t) {
    var opt = document.createElement("option");
    opt.value = t;
    opt.textContent = t;
    typeSelect.appendChild(opt);
  });

  // ---------------------------------------------------------------
  // Rendering helpers shared by Browse & Search
  // ---------------------------------------------------------------
  function displayName(r) {
    var name = r.last.toUpperCase() + ", " + r.first;
    return name;
  }

  function isRefused(r) {
    return r.tags.indexOf("Refused Oath") !== -1;
  }

  function allRefused(person) {
    return person.records.every(isRefused);
  }

  function sealSvg(refused, extraClass) {
    return (
      '<svg class="seal ' + (extraClass || "") + (refused ? " is-refused" : "") + '" viewBox="0 0 64 64" aria-hidden="true">' +
      '<use href="#tricorn-shape"></use>' +
      "</svg>"
    );
  }

  function tagChipsHtml(tags) {
    return tags
      .map(function (t) {
        var refusedClass = t === "Refused Oath" ? " is-refused" : "";
        return '<span class="tag-chip' + refusedClass + '">' + escapeHtml(t) + "</span>";
      })
      .join("");
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function renderRow(p) {
    var li = document.createElement("li");
    li.className = "ledger-row";
    var count = p.records.length;
    var snippet = count === 1
      ? p.records[0].detail || p.records[0].source
      : unique(p.records.map(function (r) { return r.source; })).join(" \u00b7 ");
    li.innerHTML =
      sealSvg(allRefused(p)) +
      '<div class="ledger-row__body">' +
      '<p class="ledger-row__name">' +
      escapeHtml(displayName(p)) +
      (p.prefix ? ' <span class="prefix">' + escapeHtml(p.prefix) + "</span>" : "") +
      (count > 1 ? ' <span class="record-count">' + count + " records</span>" : "") +
      (p.records.some(hasNote) ? ' <span class="note-flag" title="Has a Doss note">&#9998; Note</span>' : "") +
      "</p>" +
      '<div class="ledger-tags">' + tagChipsHtml(p.tags) + "</div>" +
      '<p class="ledger-row__snippet">' + escapeHtml(snippet) + "</p>" +
      "</div>" +
      '<button class="ledger-row__action" data-id="' + p.id + '">' +
      (count > 1 ? "View records" : "View record") + " &rarr;</button>";
    return li;
  }

  function renderList(container, items) {
    container.innerHTML = "";
    var frag = document.createDocumentFragment();
    items.forEach(function (r) { frag.appendChild(renderRow(r)); });
    container.appendChild(frag);
  }

  function renderPager(container, page, totalPages, onGo) {
    container.innerHTML = "";
    if (totalPages <= 1) return;
    var prev = document.createElement("button");
    prev.textContent = "\u2039 Prev";
    prev.disabled = page <= 1;
    prev.addEventListener("click", function () { onGo(page - 1); });

    var folio = document.createElement("span");
    folio.className = "folio";
    folio.textContent = "Folio " + page + " of " + totalPages;

    var next = document.createElement("button");
    next.textContent = "Next \u203a";
    next.disabled = page >= totalPages;
    next.addEventListener("click", function () { onGo(page + 1); });

    container.appendChild(prev);
    container.appendChild(folio);
    container.appendChild(next);
  }

  // Event delegation for "View record" buttons
  function wireRowClicks(container) {
    container.addEventListener("click", function (e) {
      var btn = e.target.closest(".ledger-row__action");
      if (!btn) return;
      var id = Number(btn.getAttribute("data-id"));
      var person = PEOPLE.find(function (p) { return p.id === id; });
      if (person) openModal(person);
    });
  }

  // ---------------------------------------------------------------
  // Browse
  // ---------------------------------------------------------------
  var browseList = document.getElementById("browse-list");
  var browsePager = document.getElementById("browse-pager");
  var browseCount = document.getElementById("browse-count");
  var browseSort = document.getElementById("browse-sort");
  var browsePage = 1;

  function sortedPeople() {
    var arr = PEOPLE.slice();
    var mode = browseSort.value;
    if (mode === "first-asc") {
      arr.sort(function (a, b) {
        return a.first.toUpperCase().localeCompare(b.first.toUpperCase()) ||
               a.last.toUpperCase().localeCompare(b.last.toUpperCase());
      });
    } else if (mode === "source") {
      arr.sort(function (a, b) {
        return a.source.localeCompare(b.source) ||
               a.last.toUpperCase().localeCompare(b.last.toUpperCase());
      });
    }
    // default: already sorted last-asc from data.js generation, but re-sort
    // defensively in case order was disturbed.
    else {
      arr.sort(function (a, b) {
        return a.last.toUpperCase().localeCompare(b.last.toUpperCase()) ||
               a.first.toUpperCase().localeCompare(b.first.toUpperCase());
      });
    }
    return arr;
  }

  function renderBrowsePage(page) {
    var arr = sortedPeople();
    var totalPages = Math.max(1, Math.ceil(arr.length / PAGE_SIZE));
    browsePage = Math.min(Math.max(1, page), totalPages);
    var start = (browsePage - 1) * PAGE_SIZE;
    var slice = arr.slice(start, start + PAGE_SIZE);

    browseCount.textContent =
      "Showing " + (start + 1) + "\u2013" + (start + slice.length) +
      " of " + arr.length + " names (" + PATRIOTS.length + " records)";

    renderList(browseList, slice);
    renderPager(browsePager, browsePage, totalPages, function (p) {
      renderBrowsePage(p);
      panelBrowse.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }

  browseSort.addEventListener("change", function () { renderBrowsePage(1); });
  wireRowClicks(browseList);

  // ---------------------------------------------------------------
  // Search
  // ---------------------------------------------------------------
  var searchForm = document.getElementById("search-form");
  var searchList = document.getElementById("search-list");
  var searchPager = document.getElementById("search-pager");
  var searchCount = document.getElementById("search-count");
  var searchToolbar = document.getElementById("search-toolbar");
  var searchEmpty = document.getElementById("search-empty");
  var qFirst = document.getElementById("q-first");
  var qLast = document.getElementById("q-last");
  var qClear = document.getElementById("q-clear");
  var searchPage = 1;
  var lastResults = [];
  var mentionedOnly = new Set();

  function matchesNamePart(record, needle, structuredValue) {
    if (!needle) return true;
    if (structuredValue.toLowerCase().indexOf(needle) !== -1) return true;
    // Some records (esp. court-record entries) name several people in one
    // sentence but only the primary subject is captured in first/last --
    // fall back to the full detail text (and any curator note) so a
    // search for a name mentioned elsewhere in the entry still finds it.
    var haystack = record.detail + " " + (record.doss_notes || "");
    return haystack.toLowerCase().indexOf(needle) !== -1;
  }

  function runSearch() {
    var first = qFirst.value.trim().toLowerCase();
    var last = qLast.value.trim().toLowerCase();
    var type = typeSelect.value;

    function recordMatches(r) {
      // First name searches the first name only, never details or notes.
      if (first && r.first.toLowerCase().indexOf(first) === -1) return false;
      if (last && !matchesNamePart(r, last, r.last)) return false;
      if (type && r.tags.indexOf(type) === -1) return false;
      return true;
    }

    // People whose own last name matches come first. Those found only through
    // record details or a Doss Note are listed after them, under a heading.
    mentionedOnly = new Set();

    // A name is listed if any one of its records matches the whole query.
    lastResults = PEOPLE.filter(function (p) {
      var matches = p.records.filter(recordMatches);
      if (!matches.length) return false;
      var byName = !last || matches.some(function (r) {
        return r.last.toLowerCase().indexOf(last) !== -1;
      });
      if (!byName) mentionedOnly.add(p.id);
      return true;
    }).sort(function (a, b) {
      return (mentionedOnly.has(a.id) - mentionedOnly.has(b.id)) ||
             a.last.toUpperCase().localeCompare(b.last.toUpperCase()) ||
             a.first.toUpperCase().localeCompare(b.first.toUpperCase());
    });

    renderSearchPage(1);
  }

  function renderSearchPage(page) {
    var totalPages = Math.max(1, Math.ceil(lastResults.length / PAGE_SIZE));
    searchPage = Math.min(Math.max(1, page), totalPages);
    var start = (searchPage - 1) * PAGE_SIZE;
    var slice = lastResults.slice(start, start + PAGE_SIZE);

    var hasQuery = qFirst.value.trim() || qLast.value.trim() || typeSelect.value;

    if (!hasQuery) {
      searchToolbar.classList.add("is-hidden");
      searchEmpty.classList.add("is-hidden");
      searchList.innerHTML = "";
      searchPager.innerHTML = "";
      return;
    }

    if (lastResults.length === 0) {
      searchToolbar.classList.add("is-hidden");
      searchEmpty.classList.remove("is-hidden");
      searchList.innerHTML = "";
      searchPager.innerHTML = "";
      return;
    }

    searchEmpty.classList.add("is-hidden");
    searchToolbar.classList.remove("is-hidden");
    var recordTotal = lastResults.reduce(function (n, p) { return n + p.records.length; }, 0);
    searchCount.textContent =
      "Found " + lastResults.length + " matching name" + (lastResults.length === 1 ? "" : "s") +
      " (" + recordTotal + " record" + (recordTotal === 1 ? "" : "s") + ")" +
      " \u2014 showing " + (start + 1) + "\u2013" + (start + slice.length);

    renderList(searchList, slice);

    // Heading above the first "mentioned" row on this page.
    var firstMention = slice.findIndex(function (p) { return mentionedOnly.has(p.id); });
    if (firstMention !== -1) {
      var heading = document.createElement("li");
      heading.className = "ledger-heading";
      // "Also" only makes sense when some names matched directly.
      heading.textContent = mentionedOnly.size === lastResults.length
        ? "Mentioned in these records"
        : "Also mentioned in these records";
      searchList.insertBefore(heading, searchList.children[firstMention]);
    }

    renderPager(searchPager, searchPage, totalPages, function (p) {
      renderSearchPage(p);
      panelSearch.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }

  searchForm.addEventListener("submit", function (e) {
    e.preventDefault();
    runSearch();
  });

  qClear.addEventListener("click", function () {
    qFirst.value = "";
    qLast.value = "";
    typeSelect.value = "";
    lastResults = [];
    renderSearchPage(1);
  });

  wireRowClicks(searchList);

  // ---------------------------------------------------------------
  // Modal
  // ---------------------------------------------------------------
  var overlay = document.getElementById("modal-overlay");
  var modal = document.getElementById("modal");
  var modalClose = document.getElementById("modal-close");
  var modalName = document.getElementById("modal-name");
  var modalMeta = document.getElementById("modal-meta");
  var modalTags = document.getElementById("modal-tags");
  var modalFields = document.getElementById("modal-fields");
  var modalCitation = document.getElementById("modal-citation");
  var modalNote = document.getElementById("modal-doss-note");
  var modalSeal = document.getElementById("modal-seal");
  var lastFocused = null;

  function field(dt, dd) {
    if (!dd) return "";
    return "<dt>" + escapeHtml(dt) + "</dt><dd>" + escapeHtml(dd) + "</dd>";
  }

  // Holds the separate blocks shown when a name has more than one record.
  var modalRecords = document.createElement("div");
  modalCitation.parentNode.appendChild(modalRecords);

  function fieldsHtml(r) {
    return field("Also recorded as", r.alternate) +
      field("Rank", r.rank) +
      field("Service detail", r.detail) +
      field("Dates", r.dates);
  }

  function metaText(r) {
    return r.source + (r.sourceList ? " \u2014 " + r.sourceList : "");
  }

  function recordHtml(r, i, total) {
    var asWritten = r.last + ", " + r.first + (r.prefix ? ", " + r.prefix : "");
    return '<section class="modal-record">' +
      "<h3>Record " + (i + 1) + " of " + total + "</h3>" +
      '<p class="modal-record__name">Written as: ' + escapeHtml(asWritten) + "</p>" +
      '<p class="modal-meta">' + escapeHtml(metaText(r)) + "</p>" +
      '<div class="modal-tags">' + tagChipsHtml(r.tags) + "</div>" +
      '<dl class="modal-fields">' + fieldsHtml(r) + "</dl>" +
      (hasNote(r) ? '<p class="doss-note">' + escapeHtml(r.doss_notes) + "</p>" : "") +
      '<p class="modal-citation">' + escapeHtml(r.citation) + "</p>" +
      "</section>";
  }

  function openModal(p) {
    lastFocused = document.activeElement;
    var total = p.records.length;
    var single = total === 1;
    var r = p.records[0];

    modalSeal.classList.toggle("seal--modal", true);
    modalSeal.classList.toggle("is-refused", allRefused(p));

    modalName.textContent = displayName(p) + (p.prefix ? ", " + p.prefix : "");
    modalMeta.textContent = single
      ? metaText(r)
      : total + " records share this name. We can\u2019t confirm they refer to the same person.";

    [modalTags, modalFields, modalCitation].forEach(function (el) {
      el.classList.toggle("is-hidden", !single);
    });
    modalTags.innerHTML = single ? tagChipsHtml(r.tags) : "";
    modalFields.innerHTML = single ? fieldsHtml(r) : "";
    modalCitation.textContent = single ? r.citation : "";
    modalNote.textContent = single && hasNote(r) ? r.doss_notes : "";
    modalNote.classList.toggle("is-hidden", !(single && hasNote(r)));
    modalRecords.innerHTML = single
      ? ""
      : p.records.map(function (rec, i) { return recordHtml(rec, i, total); }).join("");

    overlay.classList.remove("is-hidden");
    overlay.scrollTop = 0;
    document.body.style.overflow = "hidden";
    modalClose.focus();
  }

  function closeModal() {
    overlay.classList.add("is-hidden");
    document.body.style.overflow = "";
    if (lastFocused) lastFocused.focus();
  }

  modalClose.addEventListener("click", closeModal);
  overlay.addEventListener("click", function (e) {
    if (e.target === overlay) closeModal();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !overlay.classList.contains("is-hidden")) closeModal();
  });

  // ---------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------
  renderBrowsePage(1);
  renderSearchPage(1);
})(); 