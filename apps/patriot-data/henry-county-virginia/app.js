(function () {
  "use strict";

  var MAX_RESULTS = 25;
  var MIN_LETTERS = 2;

  // Records arrive scrambled (see scramble.py). This deters casual copying;
  // it is not encryption.
  var PATRIOTS = (function (packed) {
    var KEY = "smith-river";
    var bin = atob(packed);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i) ^ KEY.charCodeAt(i % KEY.length);
    }
    return JSON.parse(new TextDecoder("utf-8").decode(bytes));
  })(PATRIOTS_PACKED);

  // ---------------------------------------------------------------
  // Group records that share a name
  // ---------------------------------------------------------------
  // Display only: the records are never changed, and grouping does NOT mean the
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
  // Search
  // ---------------------------------------------------------------
  var searchForm = document.getElementById("search-form");
  var searchList = document.getElementById("search-list");
  var searchCount = document.getElementById("search-count");
  var searchToolbar = document.getElementById("search-toolbar");
  var searchEmpty = document.getElementById("search-empty");
  var qFirst = document.getElementById("q-first");
  var qLast = document.getElementById("q-last");
  var qClear = document.getElementById("q-clear");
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

    searchList.innerHTML = "";
    searchEmpty.classList.add("is-hidden");
    searchToolbar.classList.remove("is-hidden");

    if (first.length < MIN_LETTERS && last.length < MIN_LETTERS) {
      searchCount.textContent =
        "Type at least " + MIN_LETTERS + " letters of a first or last name.";
      return;
    }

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

    renderResults();
  }

  function renderResults() {
    if (lastResults.length === 0) {
      searchToolbar.classList.add("is-hidden");
      searchEmpty.classList.remove("is-hidden");
      return;
    }

    var shown = lastResults.slice(0, MAX_RESULTS);
    searchEmpty.classList.add("is-hidden");
    searchToolbar.classList.remove("is-hidden");
    var recordTotal = lastResults.reduce(function (n, p) { return n + p.records.length; }, 0);
    searchCount.textContent =
      "Found " + lastResults.length + " matching name" + (lastResults.length === 1 ? "" : "s") +
      " (" + recordTotal + " record" + (recordTotal === 1 ? "" : "s") + ")" +
      (lastResults.length > MAX_RESULTS
        ? ". Showing the first " + MAX_RESULTS + " \u2014 add more of the name to narrow it down."
        : "");

    renderList(searchList, shown);

    // Heading above the first "mentioned" row shown.
    var firstMention = shown.findIndex(function (p) { return mentionedOnly.has(p.id); });
    if (firstMention !== -1) {
      var heading = document.createElement("li");
      heading.className = "ledger-heading";
      // "Also" only makes sense when some names matched directly.
      heading.textContent = mentionedOnly.size === lastResults.length
        ? "Mentioned in these records"
        : "Also mentioned in these records";
      searchList.insertBefore(heading, searchList.children[firstMention]);
    }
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
    searchList.innerHTML = "";
    searchCount.textContent = "";
    searchToolbar.classList.add("is-hidden");
    searchEmpty.classList.add("is-hidden");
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
})();