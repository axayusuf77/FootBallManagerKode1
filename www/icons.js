"use strict";
/* Ikon lokal (pengganti Phosphor dari internet): <i class="ph ph-nama"> diubah menjadi SVG inline. */
(function () {
  const P = {
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    "caret-right": '<path d="M9 5l7 7-7 7"/>',
    "caret-circle-up": '<circle cx="12" cy="12" r="9"/><path d="M8 14l4-4 4 4"/>',
    "arrow-up-right": '<path d="M7 17L17 7M8 7h9v9"/>',
    heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
    "first-aid": '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M12 11v5M9.5 13.5h5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
    "chart-bar": '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    "clipboard-text": '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM8.5 12h7M8.5 16h5"/>',
    "envelope-simple": '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    "floppy-disk": '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 14h8v6H8z"/>',
    newspaper: '<rect x="3" y="5" width="15" height="14" rx="1"/><path d="M18 9h3v8a2 2 0 0 1-2 2M6 9h9M6 13h9M6 16h5"/>',
    strategy: '<path d="M5 5l5 5M10 5l-5 5"/><circle cx="17" cy="17" r="3"/><path d="M5 19c6 0 8-4 9-9 .3-1.5 1-3 3-4"/>',
    trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3M12 14v4M9 20h6"/>',
    "user-square": '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M7 19c1-3 3-4 5-4s4 1 5 4"/>',
    "users-three": '<circle cx="12" cy="8" r="3"/><circle cx="5.5" cy="10" r="2.2"/><circle cx="18.5" cy="10" r="2.2"/><path d="M6.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/>',
    binoculars: '<circle cx="7" cy="15" r="3.5"/><circle cx="17" cy="15" r="3.5"/><path d="M7 11.5V6h3v5M17 11.5V6h-3v5M10.5 14h3"/>',
    "currency-circle-dollar": '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5C14 8.5 13 8 12 8c-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5V8m0 8v1.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    "dots-nine": '<path d="M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01" stroke-width="3.2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    house: '<path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6"/>',
    "download-simple": '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    "arrows-clockwise": '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/>',
  };
  const FILL = new Set(["heart"]);
  function up(root) {
    (root.querySelectorAll ? root : document).querySelectorAll("i[class*='ph-']").forEach((el) => {
      const cl = [...el.classList], nm = cl.map((c) => c.replace(/^ph-/, "")).find((c) => P[c] && cl.includes("ph-" + c));
      if (!nm) return;
      const keep = cl.filter((c) => !/^ph(-|$)/.test(c)).join(" ");
      el.className = "inline-flex align-[-0.125em] " + keep;
      el.innerHTML = `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="${FILL.has(nm) ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[nm]}</svg>`;
    });
  }
  window.upIcons = up;
  document.addEventListener("DOMContentLoaded", () => {
    up(document);
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && up(n)))).observe(document.body, { childList: true, subtree: true });
  });
})();
