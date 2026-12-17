/* Pindahkan panel status dari sidebar ke Beranda agar sidebar tinggal navigasi ikon. */
document.addEventListener("DOMContentLoaded", () => {
  const aside = document.querySelector("aside"), ber = document.getElementById("tab-beranda");
  if (!aside || !ber) return;
  const lain = [...aside.children].filter((e) => e.tagName !== "NAV");
  lain.forEach((e, i) => { if (i === 0) e.id = "panel-status"; ber.appendChild(e); });
});
