// ============================================================
//  ページの共通部分：右上のメニュー（どのページ・どの節へも飛べる）
// ============================================================
(() => {
  "use strict";

  // 確かめ用：URLの後ろに付けると、このブラウザに残した物を消してから開く（他の処理より先に動く）
  //   ?reset … 貼った物・メモ・起動状態・起動演出を見た印を全部消す
  //   ?boot  … 起動演出を見た印だけ消す（もう一度流れる）
  {
    const q = new URLSearchParams(location.search), PFX = "memesticker.site.v1:";
    if (q.has("reset") || q.has("boot")) {
      try {
        if (q.has("reset")) {
          for (const k of Object.keys(localStorage)) if (k.startsWith(PFX)) localStorage.removeItem(k);
          for (const k of Object.keys(sessionStorage)) if (k.startsWith(PFX)) sessionStorage.removeItem(k);
        } else localStorage.removeItem(PFX + "boot");
      } catch (e) { /* 消せないだけ */ }
      q.delete("reset"); q.delete("boot");
      history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
    }
  }

  const SITE = document.currentScript.src.replace(/assets\/js\/site\.js.*$/, "");
  const PAGES = [
    ["MemeSticker", "memesticker/"],
    ["作品", "memesticker/work.html"],
    ["技術", "memesticker/tech.html"],
    ["作った人", "author/"],
  ];
  const header = document.querySelector(".site-header .wrap");
  if (!header) return;

  const btn = document.createElement("button");
  btn.className = "menu-btn"; btn.setAttribute("aria-label", "メニュー"); btn.setAttribute("aria-expanded", "false");
  btn.innerHTML = "<span></span><span></span><span></span>";
  header.appendChild(btn);

  const menu = document.createElement("nav");
  menu.className = "menu"; menu.hidden = true;
  const here = location.pathname.replace(/index\.html$/, "");
  let html = "<div class=\"mh\">ページ</div>";
  for (const [name, path] of PAGES) {
    const url = new URL(SITE + path, location.href);
    const cur = url.pathname.replace(/index\.html$/, "") === here;
    html += `<a href="${url.href}"${cur ? " aria-current=\"page\"" : ""}>${name}</a>`;
  }
  // このページの節：見出しに id が無ければ付ける
  const heads = [...document.querySelectorAll("main .sec h2, main h3[id]")];
  if (heads.length) {
    html += "<div class=\"mh\">このページ</div>";
    heads.forEach((h, i) => {
      if (!h.id) h.id = "s" + (i + 1);
      html += `<a href="#${h.id}" class="sub">${h.textContent.trim()}</a>`;
    });
  }
  html += "<div class=\"mh\">その他</div>";
  html += `<a href="${new URL(SITE + "memesticker/?boot", location.href).href}" class="sub">起動演出をもう一度見る</a>`;
  menu.innerHTML = html;
  document.body.appendChild(menu);

  // 左上のロゴ：今いるページなら、読み直さずに一番上へ戻る
  const logo = document.querySelector(".site-header .logo");
  if (logo) logo.addEventListener("click", (ev) => {
    const to = new URL(logo.getAttribute("href"), location.href).pathname.replace(/index\.html$/, "");
    if (to === location.pathname.replace(/index\.html$/, "")) { ev.preventDefault(); scrollTo({ top: 0, behavior: "smooth" }); }
  });

  const set = (open) => { menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); btn.classList.toggle("open", open); };
  btn.addEventListener("click", () => set(menu.hidden));
  menu.addEventListener("click", (ev) => { if (ev.target.closest("a")) set(false); });
  document.addEventListener("pointerdown", (ev) => { if (!menu.hidden && !ev.target.closest(".menu, .menu-btn")) set(false); });
  addEventListener("keydown", (ev) => { if (ev.key === "Escape") set(false); });
})();
