/* Shared site scripts.
   Update LINE_URL to change all LINE reservation buttons. */
var LINE_URL = "https://lin.ee/5rWzdNd";
var LINE_OA_ID = "@561wigip";
var GA_MEASUREMENT_ID = "G-6X3PD7NMMG";
var META_PIXEL_ID = "1594348069032790";
var CLARITY_PROJECT_ID = "zl3yssokb9"; // Microsoft Clarity 10 碼 Project ID，全站啟用熱圖與錄影

window.dataLayer = window.dataLayer || [];
function gtag() { window.dataLayer.push(arguments); }

(function loadMicrosoftClarity() {
  if (!CLARITY_PROJECT_ID) return;
  (function (c, l, a, r, i, t, y) {
    c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
    t = l.createElement(r); t.async = 1; t.src = "https://www.clarity.ms/tag/" + i;
    y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
  })(window, document, "clarity", "script", CLARITY_PROJECT_ID);
})();

(function loadGoogleAnalytics() {
  var script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_MEASUREMENT_ID;
  document.head.appendChild(script);

  gtag("js", new Date());
  gtag("config", GA_MEASUREMENT_ID);
})();

(function trackArticleFunnel() {
  document.addEventListener("click", function (event) {
    var link = event.target.closest("a[data-article-step]");
    if (!link) return;
    gtag("event", link.dataset.articleStep, {
      page_path: window.location.pathname,
      link_url: link.href
    });
  });

  document.addEventListener("change", function (event) {
    var checkbox = event.target;
    if (!checkbox.matches("input[data-article-self-check]") || !checkbox.checked ||
        checkbox.dataset.reported === "true") return;
    checkbox.dataset.reported = "true";
    gtag("event", "article_self_check_complete", {
      page_path: window.location.pathname
    });
  });
})();

(function loadMetaPixel() {
  if (window.fbq) return;

  var fbq = window.fbq = function () {
    fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);
  };
  if (!window._fbq) window._fbq = fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];

  var script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);

  fbq("init", META_PIXEL_ID);
  fbq("track", "PageView");
})();


// 防孤字：把一句話切成不可拆的詞組，字體放大時只在詞組之間換行（文字內容不變）
function noBreakPhrases(text) {
  // 外層再包一個 span：父層若是 flex，詞組才不會被當成多個欄位排成一列
  return "<span>" + text.split("|").map(function (part) {
    return '<span style="white-space:nowrap">' + part + "</span>";
  }).join("") + "</span>";
}

// Web Share API + 剪貼簿 fallback & Toast 提示
function showToast(message, duration) {
  duration = duration || 2600;
  var toast = document.getElementById("siteToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "siteToast";
    toast.className = "share-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.innerHTML = message;
  toast.classList.add("is-show");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(function () {
    toast.classList.remove("is-show");
  }, duration);
}
window.showToast = showToast;

function copyToClipboard(text, customSuccessMsg) {
  var successMsg = customSuccessMsg || "✓ 已複製連結至剪貼簿，可直接傳給朋友！";
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () {
      showToast(successMsg);
    }).catch(function () {
      fallbackCopy(text, successMsg);
    });
  } else {
    fallbackCopy(text, successMsg);
  }
}
window.copyToClipboard = copyToClipboard;

function fallbackCopy(text, successMsg, duration) {
  var input = document.createElement("input");
  input.value = text;
  input.style.position = "fixed";
  input.style.left = "-9999px";
  document.body.appendChild(input);
  input.select();
  try {
    if (!document.execCommand("copy")) throw new Error("Clipboard unavailable");
    showToast(successMsg, duration);
  } catch (err) {
    showToast("請手動複製連結：" + text);
  }
  document.body.removeChild(input);
}

function initShareButtons() {
  document.querySelectorAll("[data-share]").forEach(function (btn) {
    if (btn.__shareBound) return;
    btn.__shareBound = true;
    btn.addEventListener("click", function (event) {
      event.preventDefault();
      var title = btn.getAttribute("data-share-title") || document.title;
      var text = btn.getAttribute("data-share-text") || "";
      var url = btn.getAttribute("data-share-url") || window.location.href;

      var isMobileDevice = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      if (isMobileDevice && navigator.share) {
        navigator.share({
          title: title,
          text: text,
          url: url
        }).catch(function (err) {
          if (err && err.name !== "AbortError") {
            copyToClipboard(url);
          }
        });
      } else {
        copyToClipboard(url);
      }
    });
  });
}
window.initShareButtons = initShareButtons;


/* ============================================================
   CRO PART 3: 閱讀進度條、暗黑護眼模式、離開挽留、即時搜尋
   ============================================================ */

// 8. 長文頂端金色閱讀進度條
function initReadingProgressBar() {
  var isArticle = document.querySelector("article") ||
                  document.querySelector(".article-body") ||
                  document.querySelector(".guide-content") ||
                  window.location.pathname.indexOf("blog-") !== -1 ||
                  window.location.pathname.indexOf("beginner-yoga-guide") !== -1;
  if (!isArticle) return;

  var bar = document.getElementById("readingProgressBar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "readingProgressBar";
    bar.className = "reading-progress-bar";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
  }

  var ticking = false;
  function update() {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    if (max > 0) {
      var pct = Math.min(100, Math.max(0, (window.scrollY / max) * 100));
      bar.style.width = pct + "%";
    }
    ticking = false;
  }

  window.addEventListener("scroll", function () {
    if (!ticking) {
      window.requestAnimationFrame(update);
      ticking = true;
    }
  }, { passive: true });
  update();
}

// 9. 睡前護眼自動夜間暗黑模式
function initTheme() {
  function applyTheme(theme) {
    if (theme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    document.querySelectorAll(".theme-toggle-btn").forEach(function (btn) {
      if (theme === "dark") {
        btn.textContent = "☀️";
        btn.setAttribute("aria-label", "切換日間模式");
        btn.setAttribute("title", "切換日間模式");
      } else {
        btn.textContent = "🌙";
        btn.setAttribute("aria-label", "切換夜間護眼模式");
        btn.setAttribute("title", "切換夜間護眼模式");
      }
    });
  }

  var saved;
  try { saved = localStorage.getItem("sinyan_theme"); } catch (e) {}
  var currentTheme = "light";
  if (saved) {
    currentTheme = saved;
  } else {
    var h = new Date().getHours();
    var isNight = h >= 21 || h < 6;
    var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    if (isNight || prefersDark) currentTheme = "dark";
  }
  applyTheme(currentTheme);

  document.querySelectorAll(".theme-toggle-btn").forEach(function (btn) {
    if (btn.__themeBound) return;
    btn.__themeBound = true;
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      var now = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      var next = now === "dark" ? "light" : "dark";
      try { localStorage.setItem("sinyan_theme", next); } catch (e) {}
      applyTheme(next);
      if (window.showToast) {
        window.showToast(next === "dark" ? "🌙 已切換至溫潤護眼模式" : "☀️ 已切換至明亮日間模式", 2000);
      }
    });
  });
}

// 7. 離開意圖溫柔挽留彈窗（僅在知識閱讀頁／首頁的桌面端離開視窗時觸發，不干擾高意圖成交頁與手機回滑操作）
function hasPageOwnedArticleCta() {
  var mode = document.body.dataset.ctaMode;
  return mode === "soft-scan" || mode === "service-first";
}

function initExitIntentModal() {
  if (hasPageOwnedArticleCta()) return;
  var path = window.location.pathname || "";
  if (/beginner-yoga-guide|assessment|neck-release|shoulder-checkup|yoga-beginner|posture-self-test|contact/i.test(path)) return;
  if (!window.matchMedia("(any-hover: hover) and (any-pointer: fine)").matches) return;
  try {
    if (sessionStorage.getItem("sinyan_exit_modal_shown")) return;
  } catch (error) {
    return;
  }

  function createModal() {
    if (document.getElementById("exitIntentModal")) return document.getElementById("exitIntentModal");
    var div = document.createElement("div");
    div.id = "exitIntentModal";
    div.className = "exit-modal";
    div.setAttribute("aria-hidden", "true");
    div.setAttribute("role", "dialog");
    div.setAttribute("aria-modal", "true");
    div.innerHTML = [
      '<div class="exit-modal__backdrop"></div>',
      '<div class="exit-modal__dialog">',
      '  <button type="button" class="exit-modal__close" id="exitModalClose" aria-label="關閉視窗">✕</button>',
      '  <div class="exit-modal__badge">🌸 離開前專屬建議</div>',
      '  <h3 class="exit-modal__title" id="exitModalTitle">先別盲目拉筋！帶走圖解手冊，或預約 30 分鐘 AI 姿勢觀察</h3>',
      '  <p class="exit-modal__desc">不確定自己肩頸、腰背緊繃從哪來？可免費看居家 3 步驟圖解，或預約左營現場首次 NT$380 AI 姿勢觀察由老師當面解讀。</p>',
      '  <div class="exit-modal__actions">',
      '    <a href="assessment.html" class="btn exit-modal__btn-primary">🎯 了解首次 NT$380 AI 姿勢觀察</a>',
      '    <a href="beginner-yoga-guide.html" class="btn exit-modal__btn-secondary">📖 免費看 3 步驟居家圖解</a>',
      '  </div>',
      '  <button type="button" class="exit-modal__dismiss" id="exitModalDismiss">謝謝，我先逛逛（不再提示）</button>',
      '</div>'
    ].join("");
    document.body.appendChild(div);

    function closeModal() {
      div.classList.remove("is-active");
      div.setAttribute("aria-hidden", "true");
    }

    div.querySelector("#exitModalClose").addEventListener("click", closeModal);
    div.querySelector(".exit-modal__backdrop").addEventListener("click", closeModal);
    div.querySelector("#exitModalDismiss").addEventListener("click", closeModal);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && div.classList.contains("is-active")) {
        closeModal();
      }
    });

    return div;
  }

  function showModal() {
    try {
      if (sessionStorage.getItem("sinyan_exit_modal_shown")) return;
      sessionStorage.setItem("sinyan_exit_modal_shown", "true");
    } catch (error) {
      return;
    }
    var m = createModal();
    m.classList.add("is-active");
    m.setAttribute("aria-hidden", "false");
  }

  var visibleSince = performance.now();
  var sawContentPointer = false;
  var lastPointerY = null;
  var page = document.documentElement;

  document.addEventListener("visibilitychange", function () {
    visibleSince = performance.now();
    sawContentPointer = false;
    lastPointerY = null;
  });

  page.addEventListener("pointermove", function (e) {
    if (!e.isTrusted || e.pointerType !== "mouse" || e.buttons) return;
    if (e.clientY >= 48) sawContentPointer = true;
    lastPointerY = e.clientY;
  }, { passive: true });

  // 等滿 30 秒只解除限制，彈窗仍須由滑鼠實際穿過視窗頂緣觸發。
  page.addEventListener("pointerleave", function (e) {
    if (!e.isTrusted || e.pointerType !== "mouse") return;
    var leftUpward = sawContentPointer && lastPointerY !== null && e.clientY < lastPointerY &&
      e.clientY <= 0 && e.clientX >= 0 && e.clientX < page.clientWidth;
    sawContentPointer = false;
    lastPointerY = null;
    if (!leftUpward || e.relatedTarget || e.buttons || document.visibilityState !== "visible" ||
        performance.now() - visibleSince < 30000) return;
    showModal();
  }, { passive: true });
}

// 11. 捲動深度與 10 秒實質停留追蹤（診斷 4 秒跳出與頁面承接瓶頸）
function clarityTag(key, value) {
  try {
    if (typeof window.clarity === "function" && key && value) {
      window.clarity("set", String(key), String(value));
    }
  } catch (e) {}
}

function clarityEvent(name) {
  try {
    if (typeof window.clarity === "function" && name) {
      window.clarity("event", String(name));
    }
  } catch (e) {}
}

function initScrollAndEngagementTelemetry() {
  var pageSlug = window.location.pathname.split("/").pop().replace(/\.html$/, "") || "index";
  clarityTag("offer", pageSlug);

  // FAQ 展開追蹤（看清客人卡在哪些疑問）
  document.querySelectorAll("details").forEach(function (det, idx) {
    det.addEventListener("toggle", function () {
      if (!det.open || det.getAttribute("data-faq-tracked") === "1") return;
      det.setAttribute("data-faq-tracked", "1");
      var summary = det.querySelector("summary");
      var qText = summary ? summary.textContent.trim().slice(0, 60) : ("faq_" + (idx + 1));
      try {
        if (typeof gtag === "function") {
          gtag("event", "faq_expand", {
            page_path: window.location.pathname,
            question: qText
          });
        }
      } catch (err) {}
      clarityEvent("faq_expand");
    });
  });

  // 核心區塊曝光追蹤（看清客人在哪一屏離開）
  if ("IntersectionObserver" in window) {
    var sections = document.querySelectorAll("section[id], [data-track-section], main > section");
    if (sections.length > 0) {
      var seenSections = {};
      var secObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          var secId = el.id || el.getAttribute("data-track-section");
          if (!secId) {
            var h2 = el.querySelector("h2");
            secId = h2 ? h2.textContent.trim().slice(0, 30) : "";
          }
          if (!secId || seenSections[secId]) return;
          seenSections[secId] = true;
          secObserver.unobserve(el);
          try {
            if (typeof gtag === "function") {
              gtag("event", "section_view", {
                page_path: window.location.pathname,
                section_id: secId
              });
            }
          } catch (err) {}
          clarityEvent("section_" + secId.replace(/\s+/g, "_").slice(0, 32));
        });
      }, { threshold: 0.35 });
      sections.forEach(function (sec) { secObserver.observe(sec); });
    }
  }
  var firedDepths = {};
  var depths = [25, 50, 75];
  var ticking = false;

  function checkScroll() {
    var docHeight = document.documentElement.scrollHeight - window.innerHeight;
    if (docHeight <= 0) {
      ticking = false;
      return;
    }
    var pct = (window.scrollY / docHeight) * 100;
    depths.forEach(function (d) {
      if (!firedDepths[d] && pct >= d) {
        firedDepths[d] = true;
        try {
          gtag("event", "scroll_depth_milestone", {
            percent_scrolled: d,
            page_path: window.location.pathname,
            transport_type: "beacon"
          });
        } catch (err) {}
      }
    });
    ticking = false;
  }

  window.addEventListener("scroll", function () {
    if (!ticking) {
      window.requestAnimationFrame(checkScroll);
      ticking = true;
    }
  }, { passive: true });

  window.setTimeout(function () {
    if (document.visibilityState === "visible") {
      try {
        gtag("event", "page_engaged_10s", {
          page_path: window.location.pathname,
          transport_type: "beacon"
        });
      } catch (err) {}
    }
  }, 10000);
}

// 12. 銷售頁統一 Meta Pixel 深度與內容事件（ViewContent / WatchedDemo50 / Scroll75）
function initSalesPagePixelEvents() {
  var pageSlug = window.location.pathname.split("/").pop().replace(/\.html$/, "") || "index";
  var isSalesPage = document.body.getAttribute("data-cta-mode") === "service-first" ||
    /^(ai-assessment-199|assessment|neck-release|ai-head-release-699|shoulder-checkup-v1|yoga-beginner-v1|classes)$/.test(pageSlug);
  if (!isSalesPage) return;

  // 標準事件：ViewContent（延遲 3 秒或捲動 ≥10% 才送，過濾誤點機器人，每頁只送一次）
  if (!document.documentElement.getAttribute("data-viewcontent")) {
    var viewContentSent = false;
    function sendQualifiedViewContent() {
      if (viewContentSent || document.visibilityState === "hidden") return;
      viewContentSent = true;
      document.documentElement.setAttribute("data-viewcontent", "sent");
      window.removeEventListener("scroll", onVcScroll);
      var leadVal = Number(document.body.getAttribute("data-lead-value")) || 199;
      try {
        if (window.fbq) {
          fbq("track", "ViewContent", {
            content_name: pageSlug,
            content_category: "yoga_session",
            value: leadVal,
            currency: "TWD"
          });
        }
      } catch (err) {}
    }
    function onVcScroll() {
      var dh = document.documentElement.scrollHeight - window.innerHeight;
      if (dh > 0 && (window.scrollY / dh) >= 0.10) sendQualifiedViewContent();
    }
    window.addEventListener("scroll", onVcScroll, { passive: true });
    window.setTimeout(sendQualifiedViewContent, 3000);
  }

  // 自訂深度事件 1：WatchedDemo50（有 <video> 才掛載，播放達 50% 只觸發一次）
  var videos = document.querySelectorAll("video");
  if (videos.length > 0 && !document.documentElement.getAttribute("data-video50")) {
    var video50Sent = false;
    videos.forEach(function (video) {
      function onTimeUpdate() {
        if (video50Sent) return;
        if (video.duration > 0 && (video.currentTime / video.duration) >= 0.5) {
          video50Sent = true;
          document.documentElement.setAttribute("data-video50", "sent");
          video.removeEventListener("timeupdate", onTimeUpdate);
          try {
            if (window.fbq) {
              fbq("trackCustom", "WatchedDemo50", {
                content_name: "yoga-demo-video",
                offer: "yoga_session"
              });
            }
          } catch (err) {}
          try {
            if (window.gtag) {
              gtag("event", "video_progress_50", {
                page_path: window.location.pathname,
                video_title: "yoga-demo-video"
              });
            }
          } catch (err) {}
        }
      }
      video.addEventListener("timeupdate", onTimeUpdate);
    });
  }

  // 自訂深度事件 2：Scroll75（頁面滾動達 75% 只觸發一次並移除監聽）
  if (!document.documentElement.getAttribute("data-scroll75")) {
    var scroll75Sent = false;
    var scroll75Ticking = false;
    function checkScroll75() {
      scroll75Ticking = false;
      if (scroll75Sent) return;
      var docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) return;
      if ((window.scrollY / docHeight) >= 0.75) {
        scroll75Sent = true;
        document.documentElement.setAttribute("data-scroll75", "sent");
        window.removeEventListener("scroll", onScroll75);
        try {
          if (window.fbq) {
            fbq("trackCustom", "Scroll75", {
              content_name: "yoga-landing-page",
              offer: "yoga_session"
            });
          }
        } catch (err) {}
      }
    }
    function onScroll75() {
      if (scroll75Sent || scroll75Ticking) return;
      scroll75Ticking = true;
      window.requestAnimationFrame(checkScroll75);
    }
    window.addEventListener("scroll", onScroll75, { passive: true });
    checkScroll75();
  }

  // 自訂資格訊號：滑過方案價格區（供 QualifiedLead 判斷使用，需實際捲動過）
  if (!document.documentElement.getAttribute("data-qualified-price-seen")) {
    var priceTargets = document.querySelectorAll("[data-qualified-price], .lp-offer-bar, .lp-steps-wrap, [data-price-section]");
    if (priceTargets.length > 0) {
      var priceSeen = false;
      var hasScrolled = window.scrollY >= 60;
      function markPriceSeenIfReady() {
        if (priceSeen && hasScrolled) {
          document.documentElement.setAttribute("data-qualified-price-seen", "sent");
        }
      }
      function onPriceScroll() {
        if (!hasScrolled && window.scrollY >= 60) {
          hasScrolled = true;
          markPriceSeenIfReady();
        }
        if (!priceSeen) {
          priceTargets.forEach(function (el) {
            var rect = el.getBoundingClientRect();
            if (rect.top < window.innerHeight && rect.bottom > 0) {
              priceSeen = true;
            }
          });
          markPriceSeenIfReady();
        }
        if (document.documentElement.getAttribute("data-qualified-price-seen") === "sent") {
          window.removeEventListener("scroll", onPriceScroll);
        }
      }
      if ("IntersectionObserver" in window) {
        var priceObserver = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              priceSeen = true;
              markPriceSeenIfReady();
              if (document.documentElement.getAttribute("data-qualified-price-seen") === "sent") {
                priceObserver.disconnect();
                window.removeEventListener("scroll", onPriceScroll);
              }
            }
          });
        }, { threshold: 0.1 });
        priceTargets.forEach(function (el) { priceObserver.observe(el); });
      }
      window.addEventListener("scroll", onPriceScroll, { passive: true });
    }
  }
}

// 10. 毫秒級即時關鍵字模糊搜尋與標籤過濾
function initInstantSearch() {
  var searchInput = document.getElementById("blogSearchInput");
  var searchClear = document.getElementById("blogSearchClear");
  var searchCount = document.getElementById("blogSearchCount");
  var matchNum = document.getElementById("matchCount");
  var tilesContainer = document.getElementById("posts");
  var emptyMsg = document.getElementById("empty");
  var filterBtns = document.querySelectorAll(".filter-btn");

  if (!searchInput || !tilesContainer) return;

  var tiles = Array.from(tilesContainer.querySelectorAll(".tile[data-cat], .tile--featured"));
  var cached = tiles.map(function (el) {
    var h = el.querySelector("h3, b, .tbody b") ? el.querySelector("h3, b, .tbody b").textContent : "";
    var p = el.querySelector("p, .tbody span") ? el.querySelector("p, .tbody span").textContent : "";
    var cat = el.getAttribute("data-cat") || "all";
    return {
      el: el,
      cat: cat,
      searchIndex: (h + " " + p + " " + cat).toLowerCase()
    };
  });

  function filterPosts() {
    var q = searchInput.value.trim().toLowerCase();
    var activeBtn = document.querySelector(".filter-btn.is-active");
    var activeCat = activeBtn ? activeBtn.getAttribute("data-filter") : "all";

    if (searchClear) {
      searchClear.style.display = q ? "flex" : "none";
    }

    var shown = 0;
    cached.forEach(function (item) {
      var matchesCat = (activeCat === "all" || item.cat === activeCat);
      var matchesQuery = !q || item.searchIndex.indexOf(q) !== -1;

      if (matchesCat && matchesQuery) {
        item.el.classList.remove("is-hidden");
        shown++;
      } else {
        item.el.classList.add("is-hidden");
      }
    });

    if (searchCount && matchNum) {
      if (q) {
        matchNum.textContent = String(shown);
        searchCount.style.display = "block";
      } else {
        searchCount.style.display = "none";
      }
    }

    if (emptyMsg) {
      emptyMsg.style.display = shown === 0 ? "block" : "none";
      if (shown === 0 && q) {
        emptyMsg.textContent = "找不到符合「" + q + "」的教學，試試點選上方熱門主題，或換個關鍵字搜尋。";
      } else if (shown === 0) {
        emptyMsg.textContent = "這個分類的文章正在陸續整理中，先看看其他主題吧。";
      }
    }
  }

  searchInput.addEventListener("input", filterPosts);
  if (searchClear) {
    searchClear.addEventListener("click", function () {
      searchInput.value = "";
      searchInput.focus();
      filterPosts();
    });
  }

  filterBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      filterBtns.forEach(function (x) { x.classList.remove("is-active"); });
      b.classList.add("is-active");
      filterPosts();
    });
  });
}

// 12. 第 5 層防流失轉換引擎：全站 122 篇知識文章自動分流（10 秒代償盲區自測 ＋ 3 秒痛點勾選 → 動態預填 LINE #文章代碼）
function initArticleConversionWidget() {
  if (hasPageOwnedArticleCta()) return;
  var path = (window.location.pathname || "").replace(/^\/+/, "");
  if (!/^(blog-|pose-)/i.test(path)) return;
  var slug = path.replace(/\.html$/i, "");
  var ctaBox = document.querySelector("article .article-cta:not(.soft)");
  if (!ctaBox || ctaBox.querySelector(".sinyan-conv-widget")) return;

  // 若文章本身已有自訂多按鈕對照（如 blog-choosing-first-class-format.html），保留原按鈕但仍補齊預設 body data-line-message
  var hasCustomSlot = ctaBox.querySelector("[data-slot-message]");

  var trackType = "wallrope";
  if (/neck|shoulder|chest|hunch|headache|arm|jaw|sleep|bedtime|pillow|backbend|breath|massage|phone|office|chair|bracing|winter|tired|crick|frozen|upper/i.test(slug)) {
    trackType = "upper";
  } else if (/hip|pelvic|knee|numb|squat|glute|butt|low-back|standing|walking|feet|hamstring|period|balance|lifting|housework|flight|fold|hinge/i.test(slug)) {
    trackType = "lower";
  }

  var tracks = {
    upper: {
      gapTitle: "🔍 10 秒鏡前單側自測（為什麼自己拉完很快又緊回來？）",
      gapDesc: "居家伸展多半只鬆到表淺張力；如果左右肩線一高一低、轉頭兩邊緊繃差明顯，或按完隔天又緊回去，代表胸椎活動度與深層肩胛代償還沒對位。",
      pains: ["肩頸反覆緊／按摩隔天又緊", "圓肩駝背／胸口打不開", "高低肩／左右轉頭緊繃差", "想先用 AI 看懂肩頸角度"],
      offerName: "首次 NT$380 AI 姿勢觀察（原價 NT$880）",
      offerCode: "ai_assessment",
      offerValue: "380"
    },
    lower: {
      gapTitle: "🔍 10 秒坐姿／站姿單側自測（找出骨盆與下肢代償起點）",
      gapDesc: "盤腿一側膝蓋特別高、久站腰痠或下樓梯單側膝蓋卡卡，往往不是「筋太硬」，而是骨盆前後傾與深層髂腰肌／臀中肌張力失衡。",
      pains: ["盤腿坐不住／容易腳麻", "骨盆前傾／小腹凸或久站腰痠", "開髖卡卡／左右腳跨步不對稱", "想先用 AI 看懂骨盆與下肢力線"],
      offerName: "首次 NT$380 AI 姿勢觀察（原價 NT$880）",
      offerCode: "ai_assessment",
      offerValue: "380"
    },
    wallrope: {
      gapTitle: "🔍 10 秒新手避坑檢查（不用筋軟也能安全開始）",
      gapDesc: "多數新手不是不適合練瑜伽，而是少了支點、一用力就變成聳肩折腰代償。先看懂自己目前的活動度起點，再決定從壁繩或小班切入最安心。",
      pains: ["筋骨很硬／零基礎怕跟不上", "想體驗壁繩瑜伽支撐減壓", "不確定該選團課還是一對一", "想先做 NT$380 AI 姿勢觀察再決定"],
      offerName: "首次 NT$380 AI 姿勢觀察（或詢問零基礎入門班）",
      offerCode: "ai_assessment",
      offerValue: "380"
    }
  };

  var cfg = tracks[trackType];
  var times = ["平日白天", "平日晚上", "週末時段", "都可以，請推薦"];
  var selectedPain = cfg.pains[0];
  var selectedTime = times[0];

  function buildMsg() {
    return "老師您好，我看完文章（來源代碼：#" + slug + "），目前最困擾的是【" + selectedPain + "】，方便時段是【" + selectedTime + "】，想預約了解 " + cfg.offerName + "！";
  }

  // 先寫入 body 預設預填訊息，確保頁面上所有浮動/導覽/頁尾 LINE 按鈕都帶來源代碼
  if (!document.body.getAttribute("data-line-message")) {
    document.body.setAttribute("data-line-message", buildMsg());
  }

  if (hasCustomSlot) return;

  var existingBtn = ctaBox.querySelector("a.js-line");
  if (existingBtn) {
    existingBtn.style.display = "none";
  }

  var widget = document.createElement("div");
  widget.className = "sinyan-conv-widget";
  widget.innerHTML = [
    '<div class="sinyan-conv-gap"><b>' + cfg.gapTitle + '</b>' + cfg.gapDesc + '</div>',
    '<div class="sinyan-conv-step">',
    '  <span class="sinyan-conv-label">① 點選你目前最像的身體狀態（1 秒完成）：</span>',
    '  <div class="sinyan-conv-chips" data-group="pain">' + cfg.pains.map(function (p, i) {
      return '<button type="button" class="sinyan-chip' + (i === 0 ? ' is-selected' : '') + '" data-val="' + p + '">' + p + '</button>';
    }).join("") + '</div>',
    '</div>',
    '<div class="sinyan-conv-step">',
    '  <span class="sinyan-conv-label">② 你比較方便到高雄左營教室的時段：</span>',
    '  <div class="sinyan-conv-chips" data-group="time">' + times.map(function (t, i) {
      return '<button type="button" class="sinyan-chip' + (i === 0 ? ' is-selected' : '') + '" data-val="' + t + '">' + t + '</button>';
    }).join("") + '</div>',
    '</div>',
    '<div class="sinyan-conv-preview"><small>💬 點擊下方按鈕將自動帶入以下詢問文字（免打字、零壓力）：</small><span class="sinyan-preview-text"></span></div>',
    '<div class="sinyan-conv-actions">',
    '  <a href="#" class="btn js-line sinyan-conv-btn" data-line-purpose="reservation" data-cta-location="article_prefill_widget" data-offer="' + cfg.offerCode + '" data-offer-value="' + cfg.offerValue + '"><span>LINE 預約 $380 姿勢<span class="keep-tail">觀察 →</span></span></a>',
    '  <span class="sinyan-conv-sub">高雄左營新庄仔路 726 號 3 樓（近巨蛋捷運站）· 觀察後不強迫購課</span>',
    '</div>'
  ].join("");

  ctaBox.appendChild(widget);

  var previewEl = widget.querySelector(".sinyan-preview-text");
  var lineBtn = widget.querySelector(".sinyan-conv-btn");

  function syncMessage() {
    var msg = buildMsg();
    previewEl.textContent = msg;
    lineBtn.setAttribute("data-line-message", msg);
    document.body.setAttribute("data-line-message", msg);
  }
  syncMessage();

  widget.querySelectorAll(".sinyan-conv-chips").forEach(function (group) {
    var kind = group.getAttribute("data-group");
    group.querySelectorAll(".sinyan-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        group.querySelectorAll(".sinyan-chip").forEach(function (c) { c.classList.remove("is-selected"); });
        chip.classList.add("is-selected");
        if (kind === "pain") selectedPain = chip.getAttribute("data-val");
        if (kind === "time") selectedTime = chip.getAttribute("data-val");
        syncMessage();
        try {
          gtag("event", "article_pain_chip_select", {
            article_slug: slug,
            chip_group: kind,
            chip_value: chip.getAttribute("data-val"),
            page_path: window.location.pathname
          });
        } catch (err) {}
      });
    });
  });
}

document.addEventListener("DOMContentLoaded", function () {
  var articleSlugPattern = /^(?:about-wall-rope|(?:blog|pose)-[a-z0-9]+(?:-[a-z0-9]+)*)$/;
  var pageSlug = window.location.pathname.split("/").pop().replace(/\.html$/, "");
  var isReservationPage = /^(assessment|classes|neck-release)$/.test(pageSlug);
  var entryArticle = "";
  if (isReservationPage || articleSlugPattern.test(pageSlug)) {
    try {
      var entryKey = "sinyan_entry_article";
      var storedArticle = sessionStorage.getItem(entryKey) || "";
      if (articleSlugPattern.test(storedArticle)) {
        entryArticle = storedArticle;
      } else if (articleSlugPattern.test(pageSlug)) {
        sessionStorage.setItem(entryKey, pageSlug);
        entryArticle = pageSlug;
      }
    } catch (error) {
      // Privacy settings can block storage; the original LINE message still works.
    }
  }

  initReadingProgressBar();
  initTheme();
  initExitIntentModal();
  initScrollAndEngagementTelemetry();
  initSalesPagePixelEvents();
  initInstantSearch();
  initShareButtons();
  initArticleConversionWidget();
  initMobileTypographyGuard();

  // 全站手機大字體防孤箭頭、防底部懸浮條文字過長爆框
  function initMobileTypographyGuard() {
    // 1. 底部懸浮條字數封頂（避免 23–41 字長標題在 1.6x 大字體下爆高）
    document.querySelectorAll(".line-float b").forEach(function (b) {
      var raw = (b.textContent || "").replace(/\u2060/g, "").trim();
      if (raw.length <= 12) return;
      if (/AI\s*(檢測|觀察)|380/.test(raw)) {
        b.textContent = "LINE 預約 $380 姿勢觀察";
      } else if (/壁繩小班/.test(raw)) {
        b.textContent = "壁繩 $799｜一對一 $680";
      } else if (/一對一.*680|680.*一對一/.test(raw)) {
        b.textContent = "預約一對一體驗 $680";
      } else if (/1200/.test(raw)) {
        b.textContent = "預約 $1200 肩頸調整";
      }
    });

    // 2. 主要按鈕尾端箭頭（→ / ↓ / ↗）與前 2 字綁定防掉孤行
    document.querySelectorAll(".btn").forEach(function (btn) {
      if (btn.querySelector(".keep-tail")) return;
      if (btn.children.length > 0) return;
      var txt = (btn.textContent || "").trim();
      var m = txt.match(/^(.*?)(\S{1,2}\s*[→↓↗➜])$/);
      if (m && m[1].trim().length >= 2) {
        btn.textContent = "";
        var wrap = document.createElement("span");
        wrap.appendChild(document.createTextNode(m[1]));
        var tail = document.createElement("span");
        tail.className = "keep-tail";
        tail.textContent = m[2];
        wrap.appendChild(tail);
        btn.appendChild(wrap);
      }
    });
  }
  function isInAppBrowserUA() {
    var ua = navigator.userAgent || "";
    return /FBAN|FBAV|FB_IAB|Instagram|Barcelona|Threads|Line\/|MicroMessenger|;\s*wv\)/i.test(ua);
  }

  // In-App Browser (FB / IG / Threads / WebView) 跳轉 LINE 失敗時的救援彈窗
  function showLineFallbackModal(oaId, lineMessage, openUrl, onLeadConfirm, onBookingSync) {
    var existing = document.getElementById("lineFallbackModal");
    if (existing) existing.remove();

    var isInApp = isInAppBrowserUA();
    clarityEvent("line_fallback_shown");
    if (typeof gtag === "function") {
      gtag("event", "line_inapp_fallback_shown", {
        page_path: window.location.pathname,
        is_in_app: isInApp
      });
    }

    var overlay = document.createElement("div");
    overlay.id = "lineFallbackModal";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "lineFallbackTitle");
    overlay.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(18,16,14,0.68);display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(4px);";

    var card = document.createElement("div");
    card.style.cssText = "background:#fff;color:#1f2421;max-width:400px;width:100%;max-height:90vh;overflow-y:auto;-webkit-overflow-scrolling:touch;border-radius:16px;padding:22px 20px;box-shadow:0 20px 48px rgba(0,0,0,0.28);position:relative;font-family:inherit;line-height:1.6;";

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "關閉視窗");
    closeBtn.textContent = "✕";
    closeBtn.style.cssText = "position:absolute;top:12px;right:12px;width:32px;height:32px;border:none;background:#f2f0ec;color:#333;border-radius:50%;font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center;";

    var title = document.createElement("h3");
    title.id = "lineFallbackTitle";
    title.innerHTML = noBreakPhrases(isInApp ? "最後一步，|點綠色鈕直接開啟 LINE" : "沒有自動跳轉|到 LINE 嗎？");
    title.style.cssText = "margin:0 28px 8px 0;font-size:18px;font-weight:700;color:#183a2c;";

    var desc = document.createElement("p");
    desc.innerHTML = isInApp
      ? (bookingEndpoint && bookingCode
        ? noBreakPhrases("FB / IG 會暫時擋住自動跳轉。|直接點綠色鈕開 LINE，|或留手機由老師加您最快：")
        : noBreakPhrases("FB / IG 會暫時擋住自動跳轉，|請直接點下方綠色鈕|開啟 LINE。"))
      : "如果 LINE 沒有自動開啟，您可以直接複製下方 ID 加入好友，或再試一次：";
    desc.style.cssText = "margin:0 0 12px;font-size:14px;color:#4a524d;";

    var idBox = document.createElement("div");
    idBox.style.cssText = "background:#f5f7f5;border:1px solid #dce3dd;border-radius:10px;padding:12px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:10px;";

    var idText = document.createElement("div");
    idText.innerHTML = "<div style='font-size:12px;color:#626b65;'>官方 LINE ID（搜尋好友）</div><div style='font-size:16px;font-weight:700;color:#111;letter-spacing:0.3px;'>" + oaId + "</div>";

    var copyIdBtn = document.createElement("button");
    copyIdBtn.type = "button";
    copyIdBtn.textContent = "複製 ID";
    copyIdBtn.style.cssText = "background:#06c755;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;";
    copyIdBtn.addEventListener("click", function () {
      if (typeof onBookingSync === "function") onBookingSync(false);
      fallbackCopy(oaId, "✓ 已複製 LINE ID：" + oaId + "，請打開 LINE 搜尋加入！", 3500);
    });
    idBox.appendChild(idText);
    idBox.appendChild(copyIdBtn);

    card.appendChild(closeBtn);
    card.appendChild(title);
    card.appendChild(desc);

    var retryLink = document.createElement("a");
    retryLink.href = openUrl;
    retryLink.target = "_blank";
    retryLink.rel = "noopener";
    retryLink.textContent = "開啟 LINE App 預約 →";
    retryLink.style.cssText = "display:block;text-align:center;padding:13px 14px;border-radius:10px;background:#06c755;color:#fff;font-size:15.5px;font-weight:700;text-decoration:none;margin-bottom:10px;box-shadow:0 6px 16px rgba(6,199,85,0.28);";
    retryLink.addEventListener("click", function () {
      clarityEvent("line_fallback_open_line_click");
      if (typeof gtag === "function") {
        gtag("event", "line_fallback_open_line_click", { page_path: window.location.pathname });
      }
      if (typeof onLeadConfirm === "function") onLeadConfirm("modal_open_line");
    });
    card.appendChild(retryLink);

    if (bookingEndpoint && bookingCode) {
      var phoneBox = document.createElement("div");
      phoneBox.style.cssText = "background:#f0f7f3;border:1px solid #b9d7c5;border-radius:10px;padding:12px;margin-bottom:10px;";
      var phoneTitle = document.createElement("div");
      phoneTitle.innerHTML = noBreakPhrases("不想切換畫面？|留手機由老師加您 LINE：");
      phoneTitle.style.cssText = "font-size:13px;font-weight:700;color:#183a2c;margin-bottom:8px;";
      var phoneRow = document.createElement("div");
      phoneRow.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;";
      var phoneInput = document.createElement("input");
      phoneInput.type = "tel";
      phoneInput.inputMode = "tel";
      phoneInput.maxLength = 15;
      phoneInput.placeholder = "09xx-xxx-xxx";
      phoneInput.setAttribute("aria-label", "手機號碼");
      phoneInput.style.cssText = "flex:99 1 9em;min-width:0;min-height:44px;padding:8px 10px;border:1px solid #b9d7c5;border-radius:8px;font-size:16px;background:#fff;color:#111;";
      var phoneBtn = document.createElement("button");
      phoneBtn.type = "button";
      phoneBtn.textContent = "請老師加我";
      phoneBtn.style.cssText = "flex:1 0 auto;background:#183a2c;color:#fff;border:none;border-radius:8px;min-height:44px;padding:8px 12px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;";
      var phoneMsg = document.createElement("div");
      phoneMsg.style.cssText = "font-size:12px;color:#b42318;margin-top:6px;display:none;";
      phoneMsg.setAttribute("role", "status");

      phoneBtn.addEventListener("click", async function () {
        var digits = (phoneInput.value || "").replace(/[^0-9]/g, "");
        if (!/^09\d{8}$/.test(digits)) {
          phoneMsg.textContent = "請輸入 09 開頭的 10 碼手機號碼";
          phoneMsg.style.color = "#b42318";
          phoneMsg.style.display = "block";
          return;
        }
        refreshAdCookies();
        var activeRecord = bookingRecordsByCode.get(bookingCode) || {};
        var phoneLeadEventId = leadEventId(bookingCode);
        var shouldSendPhoneCapiLead = !sentCapiLeadCodes.has(bookingCode);
        var pPayload = JSON.stringify({
          action: "update_phone",
          code: bookingCode,
          phone: digits,
          request_id: genRequestId(),
          fbc: bookingFbc,
          fbp: bookingFbp,
          offer: activeRecord.offer || "",
          value: activeRecord.value,
          user_agent: navigator.userAgent,
          send_capi_lead: shouldSendPhoneCapiLead ? "yes" : "",
          lead_event_id: shouldSendPhoneCapiLead ? phoneLeadEventId : "",
          page_url: window.location.origin + window.location.pathname
        });
        phoneBtn.disabled = true;
        if (verifyBookingReply) {
          phoneBtn.textContent = "送出中…";
          phoneMsg.style.display = "none";
        }
        try {
          if (verifyBookingReply) {
            // 後端明確回 ok:true 才算成功：先確認名單已建立，再確認手機已寫入（含同步 CAPI Lead）
            await sendBookingRecordVerified(bookingCode, false);
            await postBookingVerified(pPayload);
            if (shouldSendPhoneCapiLead) sentCapiLeadCodes.add(bookingCode);
          } else {
            // 內建瀏覽器延後建列時，必須先等 Leads 建列完成再送 update_phone，避免後端找不到預約碼而漏掉手機與通知信
            if (typeof onBookingSync === "function") {
              await onBookingSync(true, false);
            }
            if (paidBookingPage) {
              if (!navigator.sendBeacon || !navigator.sendBeacon(bookingEndpoint, pPayload)) {
                await fetch(bookingEndpoint, { method: "POST", body: pPayload, keepalive: true, mode: "no-cors" });
              }
            } else {
              var result = await fetch(bookingEndpoint, { method: "POST", body: pPayload, headers: { "Content-Type": "text/plain;charset=UTF-8" } });
              if (!result.ok) throw new Error("phone update failed");
            }
            if (shouldSendPhoneCapiLead) sentCapiLeadCodes.add(bookingCode);
          }
        } catch (error) {
          phoneBtn.disabled = false;
          phoneBtn.textContent = "請老師加我";
          phoneMsg.textContent = verifyBookingReply
            ? "還沒有送出成功，請再按一次，或點上方綠色鈕開啟 LINE。"
            : "送出沒有成功，請再試一次或使用下方 LINE 按鈕。";
          phoneMsg.style.color = "#b42318";
          if (verifyBookingReply) clarityEvent("line_fallback_phone_failed");
          phoneMsg.style.display = "block";
          return;
        }
        if (typeof gtag === "function") {
          gtag("event", "line_fallback_phone_submitted", { page_path: window.location.pathname });
        }
        clarityEvent("line_fallback_phone_submitted");
        if (typeof onLeadConfirm === "function") onLeadConfirm("modal_phone_submit");
        phoneBox.setAttribute("data-submitted", "1");
        phoneRow.style.display = "none";
        phoneMsg.textContent = "✓ 已收到！老師會盡快加您的 LINE 與您確認名額（預約碼 " + bookingCode + "）。";
        phoneMsg.style.color = "#146c43";
        phoneMsg.style.fontWeight = "600";
        phoneMsg.style.display = "block";
      });

      phoneRow.appendChild(phoneInput);
      phoneRow.appendChild(phoneBtn);
      phoneBox.appendChild(phoneTitle);
      phoneBox.appendChild(phoneRow);
      phoneBox.appendChild(phoneMsg);
      card.appendChild(phoneBox);
    }

    var moreDetails = document.createElement("details");
    moreDetails.style.cssText = "margin-top:8px;border:1px solid #e6dfd5;border-radius:10px;background:#faf8f5;padding:8px 12px;";
    var moreSummary = document.createElement("summary");
    moreSummary.innerHTML = noBreakPhrases("打不開 LINE？|其他方式|（複製 ID、|預填文字、|粉專私訊）");
    moreSummary.style.cssText = "cursor:pointer;font-size:13px;font-weight:600;color:#4a524d;list-style:none;outline:none;padding:2px 0;";
    moreDetails.appendChild(moreSummary);

    var moreBody = document.createElement("div");
    moreBody.style.cssText = "margin-top:10px;";
    moreBody.appendChild(idBox);

    if (lineMessage) {
      var msgBox = document.createElement("div");
      msgBox.style.cssText = "background:#fff;border:1px solid #e6dfd5;border-radius:10px;padding:10px 12px;margin-bottom:10px;";
      var msgLabel = document.createElement("div");
      msgLabel.textContent = "預約詢問文字（加入後貼上即可）：";
      msgLabel.style.cssText = "font-size:12px;color:#6b6359;margin-bottom:4px;";
      var msgPreview = document.createElement("div");
      msgPreview.textContent = lineMessage;
      msgPreview.style.cssText = "font-size:13px;color:#2c2824;margin-bottom:8px;word-break:break-word;";
      var copyMsgBtn = document.createElement("button");
      copyMsgBtn.type = "button";
      copyMsgBtn.textContent = "複製預約文字";
      copyMsgBtn.style.cssText = "width:100%;background:#183a2c;color:#fff;border:none;border-radius:8px;padding:8px 12px;font-size:13px;font-weight:600;cursor:pointer;";
      copyMsgBtn.addEventListener("click", function () {
        if (typeof onBookingSync === "function") onBookingSync(false);
        fallbackCopy(lineMessage, "✓ 已複製預約文字，貼進 LINE 聊天室就完成了！", 3500);
      });
      msgBox.appendChild(msgLabel);
      msgBox.appendChild(msgPreview);
      msgBox.appendChild(copyMsgBtn);
      moreBody.appendChild(msgBox);
    }

    var messengerLink = document.createElement("a");
    messengerLink.href = "https://m.me/268106253351264";
    messengerLink.target = "_blank";
    messengerLink.rel = "noopener";
    messengerLink.textContent = "或直接傳 FB 粉專私訊預約 →";
    messengerLink.style.cssText = "display:block;text-align:center;padding:10px 14px;border-radius:8px;background:#eef3ff;border:1px solid #c7d7fe;color:#1d4ed8;font-size:14px;font-weight:700;text-decoration:none;margin-bottom:10px;";
    messengerLink.addEventListener("click", function () {
      if (typeof gtag === "function") {
        gtag("event", "line_fallback_messenger_click", { page_path: window.location.pathname });
      }
      clarityEvent("line_fallback_messenger_click");
      if (typeof onLeadConfirm === "function") onLeadConfirm("modal_messenger_click");
    });

    var tip = document.createElement("p");
    tip.innerHTML = "💡 小提示：若仍無法開啟，請點畫面右上角 <strong>⋯</strong> → 選擇「<strong>在瀏覽器中開啟</strong>」後再點按鈕。";
    tip.style.cssText = "margin:0;font-size:12px;color:#626b65;";

    moreBody.appendChild(messengerLink);
    moreBody.appendChild(tip);
    moreDetails.appendChild(moreBody);
    card.appendChild(moreDetails);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    function closeModal() {
      var pb = card.querySelector("[data-submitted='1']");
      if (!pb) clarityEvent("line_fallback_closed");
      overlay.remove();
      document.removeEventListener("keydown", onEsc);
    }
    function onEsc(e) {
      if (e.key === "Escape") closeModal();
    }
    closeBtn.addEventListener("click", closeModal);
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeModal();
    });
    document.addEventListener("keydown", onEsc);
  }

  window.scheduleLineFallback = function (oaId, lineMessage, openUrl) {
    var leftPage = false;
    function onVisibility() {
      if (document.hidden) leftPage = true;
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.setTimeout(function () {
      document.removeEventListener("visibilitychange", onVisibility);
      if (!leftPage && !document.hidden) {
        showLineFallbackModal(oaId, lineMessage, openUrl);
      }
    }, 1300);
  };

  var DEFAULT_BOOKING_ENDPOINT = "https://script.google.com/macros/s/AKfycbwswPxK-Z_xRvxLjOy23XVRffV_uKsI5hTJaxoYmoXYisUNDiVrif2QqY-YPvHuc9bY/exec";
  var trackPage = document.body.getAttribute("data-booking-track") === "true";
  var paidBookingPage = /^(sat-yoga-799|yoga-group-799|yoga-1on1-680|ai-observe-399|yoga-pack-1350)$/.test(pageSlug);
  // 逐頁啟用：<body data-booking-verify="true"> 的頁面，留手機必須讀到後端 ok:true 才顯示成功與送 Lead
  var verifyBookingReply = paidBookingPage && document.body.getAttribute("data-booking-verify") === "true";
  var bookingEndpoint = trackPage || document.querySelector('a.js-line[data-booking-track="true"]')
    ? (paidBookingPage
      ? (document.body.getAttribute("data-booking-endpoint") || DEFAULT_BOOKING_ENDPOINT)
      : "https://studio-line-webhooks.melvinlin07.workers.dev/inquiry/yoga") : "";
  var bookingFbc = "";
  var bookingFbp = "";
  var bookingUtmContent = "";
  var bookingUtm = { utm_source: "", utm_medium: "", utm_campaign: "", utm_content: "" };
  var bookingCode = "";
  var codesByOffer = new Map();
  var pendingBookingPayloads = new Map();
  var sentBookingCodes = new Set();
  var sentCapiLeadCodes = new Set();
  var bookingPayloadsByCode = new Map();
  var bookingRecordsByCode = new Map();
  function readAdCookie(key) {
    var m = document.cookie.match(new RegExp("(?:^|;\\s*)_" + key + "=([^;]*)"));
    return m ? m[1] : "";
  }
  function refreshAdCookies() {
    var nowMs = Date.now();
    var freshFbc = readAdCookie("fbc");
    if (freshFbc && freshFbc !== bookingFbc) {
      bookingFbc = freshFbc.slice(0, 350);
      try {
        localStorage.setItem("sinyan_fbc", bookingFbc);
        localStorage.setItem("sinyan_fbc_ts", String(nowMs));
        sessionStorage.setItem("sinyan_fbc", bookingFbc);
      } catch (e) {}
    }
    var freshFbp = readAdCookie("fbp");
    if (freshFbp && freshFbp !== bookingFbp) {
      bookingFbp = freshFbp.slice(0, 350);
      try {
        localStorage.setItem("sinyan_fbp", bookingFbp);
        localStorage.setItem("sinyan_fbp_ts", String(nowMs));
        sessionStorage.setItem("sinyan_fbp", bookingFbp);
      } catch (e) {}
    }
  }
  function leadEventId(code) {
    var clean = String(code || "").replace(/[^A-Za-z0-9_-]/g, "");
    return clean ? ("yoga-lead-" + clean) : "";
  }
  function buildBookingPayload(code, sendCapiLead) {
    var rec = bookingRecordsByCode.get(code);
    if (!rec) return bookingPayloadsByCode.get(code) || "";
    refreshAdCookies();
    rec.fbc = bookingFbc || rec.fbc || "";
    rec.fbp = bookingFbp || rec.fbp || "";
    var out = Object.assign({}, rec);
    if (sendCapiLead) {
      out.send_capi_lead = "yes";
      out.lead_event_id = leadEventId(code);
    }
    var serialized = JSON.stringify(out);
    bookingPayloadsByCode.set(code, serialized);
    return serialized;
  }
  // 廣告審查機器人（Meta 機房）點按鈕不記錄：由中繼程式依網路來源判斷；問不到就照常記錄
  fetch("https://studio-line-webhooks.melvinlin07.workers.dev/visitor")
    .then(function (res) { return res.json(); })
    .then(function (info) {
      if (!info || info.bot !== true) return;
      window["ga-disable-" + GA_MEASUREMENT_ID] = true;
      fbq("consent", "revoke");
      bookingEndpoint = "";
    })
    .catch(function () {});
  // text/plain 不觸發 CORS preflight；12 秒內沒讀到 JSON 的 ok:true 一律視為失敗
  async function postBookingVerified(payload) {
    var controller = new AbortController();
    var timer = window.setTimeout(function () { controller.abort(); }, 12000);
    try {
      var response = await fetch(bookingEndpoint, {
        method: "POST",
        body: payload,
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        signal: controller.signal
      });
      if (!response.ok) throw new Error("booking http " + response.status);
      var reply = JSON.parse(await response.text());
      if (!reply || reply.ok !== true) throw new Error("booking not accepted");
    } finally {
      window.clearTimeout(timer);
    }
  }
  // 後端以預約碼去重，重送同一筆不會多一列；先前用 beacon 送過也要再確認一次
  async function sendBookingRecordVerified(code, sendCapiLead) {
    var payload = buildBookingPayload(code, !!sendCapiLead);
    if (!payload) throw new Error("booking payload missing");
    await postBookingVerified(payload);
    sentBookingCodes.add(code);
    if (sendCapiLead) sentCapiLeadCodes.add(code);
    pendingBookingPayloads.delete(code);
  }
  function sendPendingBookingRecord(code, waitForNetwork, sendCapiLead) {
    if (!code || !bookingEndpoint) return Promise.resolve(false);
    var needCapiLead = !!sendCapiLead && !sentCapiLeadCodes.has(code);
    if (sentBookingCodes.has(code) && !needCapiLead) {
      return Promise.resolve(false);
    }
    var payload = buildBookingPayload(code, needCapiLead);
    if (!payload) return Promise.resolve(false);
    var wasSentBefore = sentBookingCodes.has(code);
    sentBookingCodes.add(code);
    if (needCapiLead) sentCapiLeadCodes.add(code);
    pendingBookingPayloads.delete(code);
    if (waitForNetwork) {
      return fetch(bookingEndpoint, { method: "POST", body: payload, keepalive: true, mode: "no-cors" })
        .then(function () { return true; })
        .catch(function (err) {
          if (!wasSentBefore) sentBookingCodes.delete(code);
          if (needCapiLead) sentCapiLeadCodes.delete(code);
          pendingBookingPayloads.set(code, payload);
          throw err;
        });
    }
    if (!navigator.sendBeacon || !navigator.sendBeacon(bookingEndpoint, payload)) {
      fetch(bookingEndpoint, { method: "POST", body: payload, keepalive: true, mode: "no-cors" }).catch(function () {});
    }
    return Promise.resolve(true);
  }
  function genRequestId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }
  (function initAttributionStorage() {
    var params = new URLSearchParams(window.location.search);
    var clickId = params.get("fbclid");
    var nowMs = Date.now();
    var maxAgeMs = 90 * 86400000;
    try {
      var savedFbc = localStorage.getItem("sinyan_fbc") || sessionStorage.getItem("sinyan_fbc") || "";
      var savedAt = Number(localStorage.getItem("sinyan_fbc_ts") || 0);
      if (savedFbc && (!savedAt || (nowMs - savedAt) < maxAgeMs)) {
        bookingFbc = savedFbc;
      }
      var savedFbp = localStorage.getItem("sinyan_fbp") || sessionStorage.getItem("sinyan_fbp") || "";
      var savedFbpAt = Number(localStorage.getItem("sinyan_fbp_ts") || 0);
      if (savedFbp && (!savedFbpAt || (nowMs - savedFbpAt) < maxAgeMs)) {
        bookingFbp = savedFbp;
      }
      ["utm_source", "utm_medium", "utm_campaign", "utm_content"].forEach(function (k) {
        var v = localStorage.getItem("sinyan_" + k) || sessionStorage.getItem("sinyan_" + k) || "";
        var ts = Number(localStorage.getItem("sinyan_" + k + "_ts") || 0);
        if (v && (!ts || (nowMs - ts) < maxAgeMs)) bookingUtm[k] = v;
      });
    } catch (e) {}
    if (clickId && /^[A-Za-z0-9_-]{8,512}$/.test(clickId) &&
        !bookingFbc.endsWith("." + clickId)) {
      bookingFbc = "fb.1." + nowMs + "." + clickId;
      try {
        localStorage.setItem("sinyan_fbc", bookingFbc);
        localStorage.setItem("sinyan_fbc_ts", String(nowMs));
        sessionStorage.setItem("sinyan_fbc", bookingFbc);
      } catch (e) {}
    }
    ["utm_source", "utm_medium", "utm_campaign", "utm_content"].forEach(function (k) {
      var incoming = String(params.get(k) || "").trim().slice(0, 200);
      if (incoming) {
        bookingUtm[k] = incoming;
        try {
          localStorage.setItem("sinyan_" + k, incoming);
          localStorage.setItem("sinyan_" + k + "_ts", String(nowMs));
          sessionStorage.setItem("sinyan_" + k, incoming);
        } catch (e) {}
      }
    });
    refreshAdCookies();
    bookingUtmContent = bookingUtm.utm_content || "";
    if (bookingUtmContent) clarityTag("utm_content", bookingUtmContent);
    if (bookingUtm.utm_source) clarityTag("utm_source", bookingUtm.utm_source);
  })();

  function appendBookingCode(message, anchorEl, deferPost, sendCapiLead) {
    var key = anchorEl.dataset.offer || document.body.dataset.offer || pageSlug;
    bookingCode = codesByOffer.get(key) || "";
    if (bookingCode) {
      clarityTag("booking_code", bookingCode);
      if (!deferPost) sendPendingBookingRecord(bookingCode, false, !!sendCapiLead);
      return message + "（預約碼：" + bookingCode + "）";
    }
    try {
      var alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
      var random = window.crypto.getRandomValues(new Uint32Array(5));
      var code = "#Y" + Array.from(random, function (value) {
        return alphabet[value % alphabet.length];
      }).join("");
      refreshAdCookies();
      var body = document.body;
      var offerSlug = (anchorEl && anchorEl.getAttribute("data-offer")) ||
        body.getAttribute("data-offer") ||
        window.location.pathname.replace(/^\/|\.html$/g, "") ||
        "yoga-offer";
      var offerValue = Number(
        (anchorEl && (anchorEl.getAttribute("data-offer-value") || anchorEl.getAttribute("data-lead-value"))) ||
        body.getAttribute("data-lead-value")
      ) || 799;
      var recordObj = {
        code: code,
        request_id: genRequestId(),
        fbc: bookingFbc,
        fbp: bookingFbp,
        offer: offerSlug,
        value: paidBookingPage ? offerValue : undefined,
        utm_source: bookingUtm.utm_source || "",
        utm_medium: bookingUtm.utm_medium || "",
        utm_campaign: bookingUtm.utm_campaign || "",
        utm_content: bookingUtmContent,
        page_url: window.location.origin + window.location.pathname +
          (entryArticle && entryArticle !== pageSlug ? "?entry_article=" + encodeURIComponent(entryArticle) : ""),
        user_agent: navigator.userAgent,
        created_at: new Date().toISOString()
      };
      bookingRecordsByCode.set(code, recordObj);
      var payload = buildBookingPayload(code, !!sendCapiLead);
      pendingBookingPayloads.set(code, payload);
      codesByOffer.set(key, code);
      bookingCode = code;
      clarityTag("booking_code", bookingCode);
      clarityEvent("booking_code_created");
      if (!deferPost) sendPendingBookingRecord(code, false, !!sendCapiLead);
      return message + "（預約碼：" + bookingCode + "）";
    } catch (e) {
      return message;
    }
  }

  // LINE reservation buttons
  document.querySelectorAll("a.js-line").forEach(function (a) {
    a.href = LINE_URL;
    a.target = "_blank";
    a.rel = "noopener";
    a.addEventListener("click", function (event) {
      event.preventDefault();

      // 每頁可用 <body data-lead-value / data-lead-name / data-lead-category> 覆寫；
      // 未設定時沿用預設（AI 體態檢測、380），確保其他既有頁面行為不變。
      var body = document.body;
      var leadValue = Number(body.getAttribute("data-lead-value")) || 380;
      var leadName = body.getAttribute("data-lead-name") || "LINE AI posture assessment reservation";
      var leadCategory = body.getAttribute("data-lead-category") || "AI posture assessment";
      // 修正 Meta 演算法餵毒：未經表單或後端確認的純 LINE 連結點擊預設送 Contact，
      // 真正完成站內預約表單的提交才保留標準 Lead 給廣告演算法優化用。
      var lineEventName = a.getAttribute("data-line-event") || body.getAttribute("data-line-event") || "Contact";
      // 按鈕層級用途分類（同一訊號也驅動下方 Meta 的 LineClick / ReservationIntent）。
      var linePurpose = a.getAttribute("data-line-purpose") || "";
      var offer = a.getAttribute("data-offer") || "";
      var ropeFlow = pageSlug === "about-wall-rope" || !!a.closest("#wall-rope-friday");
      if (ropeFlow) {
        leadValue = Number(a.dataset.offerValue) || 0;
        leadName = offer;
        leadCategory = "Yoga class inquiry";
        clarityTag("offer", offer);
      }
      var ctaLocation = a.getAttribute("data-cta-location") || "";
      if (!ctaLocation) {
        if (a.classList.contains("line-float")) {
          ctaLocation = "float";
        } else if (a.classList.contains("nav-cta-btn")) {
          ctaLocation = "header_nav";
        } else if (a.closest("footer, .site-footer")) {
          ctaLocation = "footer";
        } else {
          var docHeight = Math.max(document.documentElement.scrollHeight, 1);
          var btnTop = a.getBoundingClientRect().top + window.scrollY;
          if (a.closest(".hero, .early-cta, .top-card, .quick-cta") || (btnTop / docHeight) <= 0.35) {
            ctaLocation = "top_30_card";
          } else {
            ctaLocation = "mid_or_bottom_cta";
          }
        }
      }

      // GA4：contact 用途的 LINE 點擊送 line_contact_click（不帶預約 value），
      // reservation 與未分類（unclassified）維持原本的 line_reservation_click，不影響其他既有頁面。
      var gaEventName = linePurpose === "contact" ? "line_contact_click" : "line_reservation_click";
      var gaParams = {
        link_url: LINE_URL,
        link_text: a.textContent.trim(),
        page_path: window.location.pathname,
        cta_location: ctaLocation
      };
      if (offer) gaParams.offer = offer;
      if (entryArticle) gaParams.entry_article = entryArticle;
      if (linePurpose !== "contact") {
        gaParams.value = leadValue;
        gaParams.currency = "TWD";
      }
      gtag("event", gaEventName, gaParams);
      if (ctaLocation === "top_30_card" || /^(top|early|hero)/i.test(ctaLocation)) {
        gtag("event", "top_card_cta_click", {
          page_path: window.location.pathname,
          cta_location: ctaLocation,
          offer: offer || "none",
          link_text: gaParams.link_text
        });
      }
      var isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      var isInAppBrowser = isMobile && isInAppBrowserUA();
      var leadOnce = lineEventName === "Lead" && body.getAttribute("data-lead-once") === "true";
      var pageRoot = document.documentElement;
      function fireLeadOnce(triggerSource, eventId) {
        if (!leadOnce || pageRoot.getAttribute("data-lead-sent") !== "sent") {
          var leadParams = {
            content_name: leadName,
            content_category: leadCategory,
            value: leadValue,
            currency: "TWD",
            trigger_source: triggerSource || "direct_click"
          };
          if (eventId && lineEventName === "Lead") {
            fbq("track", lineEventName, leadParams, { eventID: eventId });
          } else {
            fbq("track", lineEventName, leadParams);
          }
          if (leadOnce) pageRoot.setAttribute("data-lead-sent", "sent");
        }
      }

      // ── Phase 1 shadow events (migration, does not replace legacy Lead/Contact above) ──
      // Button-level classification takes priority; unclassified buttons still get LineClick
      // (with no offer/value guessing) but never ReservationIntent.
      // (linePurpose, ctaLocation, offer already read above, reused here for the Meta side.)

      var lineClickParams = {
        page_path: window.location.pathname,
        cta_location: ctaLocation,
        cta_purpose: linePurpose || "unclassified"
      };
      if (offer) lineClickParams.offer = offer;
      fbq("trackCustom", "LineClick", lineClickParams);

      // ReservationIntent requires the button's own explicit reservation wording
      // (data-line-purpose="reservation"), never inferred from the offer/destination alone.
      if (linePurpose === "reservation") {
        var reservationParams = {
          page_path: window.location.pathname,
          cta_location: ctaLocation
        };
        if (offer) reservationParams.offer = offer;
        var offerValue = a.getAttribute("data-offer-value");
        if (offerValue) {
          reservationParams.value = Number(offerValue);
          reservationParams.currency = "TWD";
        }
        fbq("trackCustom", "ReservationIntent", reservationParams);

        // 黃金代理事件 QualifiedLead：移入與 Lead 相同的確認門檻（外部瀏覽器立即送、內建瀏覽器須於彈窗確認後才送）
        // 條件：同時滿足「(已滑過方案價格區 或 Scroll75 或 WatchedDemo50) AND 點擊 LINE 預約按鈕」
        // 同一次瀏覽只送 1 次，參數僅帶中性商業資訊（offer / value / currency），保留原本 Lead 不動
      }

      function fireQualifiedLeadOnce() {
        if (linePurpose !== "reservation") return;
        var hasQualifiedEngagement =
          pageRoot.getAttribute("data-qualified-price-seen") === "sent" ||
          pageRoot.getAttribute("data-scroll75") === "sent" ||
          pageRoot.getAttribute("data-video50") === "sent";
        if (hasQualifiedEngagement && pageRoot.getAttribute("data-qualified-lead-sent") !== "sent") {
          var qlOffer = offer || body.getAttribute("data-offer") ||
            (window.location.pathname.split("/").pop().replace(/\.html$/, "") || "yoga_session");
          var qlValue = Number(
            a.getAttribute("data-offer-value") ||
            a.getAttribute("data-lead-value") ||
            body.getAttribute("data-lead-value")
          ) || leadValue;
          fbq("trackCustom", "QualifiedLead", {
            offer: qlOffer,
            value: qlValue,
            currency: "TWD"
          });
          pageRoot.setAttribute("data-qualified-lead-sent", "sent");
        }
      }

      if (!isInAppBrowser) {
        fireQualifiedLeadOnce();
      }

      // 若按鈕或 <body> 設定 data-line-message，同步複製到剪貼簿，
      // 手機端以 LINE oaMessage 協議直接喚起 LINE App 並填入訊息；
      // 桌機端開啟 LINE 加好友/QR 頁面（避免桌面瀏覽器 line.me/R 302 轉跳行銷首頁），用戶可直接貼上預填文字。
      // 未設定時維持原行為（開啟 LINE_URL），不影響其他既有頁面。
      var lineMessage = a.getAttribute("data-line-message") || body.getAttribute("data-line-message");
      if (lineMessage && entryArticle && entryArticle !== pageSlug &&
          (ropeFlow || (linePurpose === "reservation" && isReservationPage))) {
        lineMessage += "（初次閱讀：#" + entryArticle + "）";
      }
      bookingCode = "";
      var willDirectLead = lineEventName === "Lead" && !isInAppBrowser;
      if (bookingEndpoint && (trackPage || a.dataset.bookingTrack === "true") &&
          lineMessage && linePurpose === "reservation") {
        lineMessage = appendBookingCode(lineMessage, a, isInAppBrowser, willDirectLead);
      }
      var activeBookingCode = bookingCode;
      var activeLeadEventId = leadEventId(activeBookingCode);
      // 內建瀏覽器（FB/IG/Threads/WebView）先跳出精簡彈窗，等使用者真正點「開啟 LINE App」、「送出手機」或「粉專私訊」才送 Lead（網頁＋後端共用 eventID 去重）。
      if (!(lineEventName === "Lead" && isInAppBrowser)) {
        fireLeadOnce("direct_click", activeLeadEventId);
      }
      function syncBookingRecord(waitForNetwork, sendCapiLead) {
        return sendPendingBookingRecord(activeBookingCode, waitForNetwork, !!sendCapiLead);
      }
      function confirmModalReservation(triggerSource) {
        fireLeadOnce(triggerSource, activeLeadEventId);
        fireQualifiedLeadOnce();
        // 留手機路徑已於 update_phone 帶手機號同步送出 CAPI Lead，其餘（開 LINE App／粉專私訊）由此補送
        var sendServerLead = lineEventName === "Lead" && triggerSource !== "modal_phone_submit";
        syncBookingRecord(false, sendServerLead);
      }
      if (lineMessage) {
        try { copyToClipboard(lineMessage, noBreakPhrases("已複製詢問文字，|進入 LINE 後可貼上送出。")); }
        catch (e) { fallbackCopy(lineMessage, "已複製詢問文字", 3200); }
      }
      var openUrl = lineMessage
        ? (isMobile ? "https://line.me/R/oaMessage/" + encodeURIComponent(LINE_OA_ID) + "/?" + encodeURIComponent(lineMessage) : LINE_URL)
        : LINE_URL;

      if (isMobile) {
        if (isInAppBrowser) {
          // FB / IG / Threads / WebView 內建瀏覽器中，直接跳轉或自動 window.open 都會洗掉或蓋住原頁面，
          // 改為穩穩留在原頁顯示精簡雙軌卡片（開啟 LINE App / 留手機由老師加），並於實際動作時才觸發 Lead、QualifiedLead 與寫入 Leads 表。
          showLineFallbackModal(LINE_OA_ID, lineMessage, openUrl, confirmModalReservation, syncBookingRecord);
        } else {
          // 一般外部瀏覽器（Safari / Chrome）：維持同步跳轉以保留 User Gesture＋1.3 秒保底救援
          window.scheduleLineFallback(LINE_OA_ID, lineMessage, openUrl);
          window.location.href = openUrl;
        }
      } else {
        window.open(openUrl, "_blank", "noopener");
      }
    });
  });

  // 全站保底防呆：未來任何新頁面或動態產生的 LINE 連結（即使忘記加 class="js-line"），
  // 在手機端點擊時一律同步喚醒 LINE 並掛上 1.3 秒內建瀏覽器救援機制，絕不延遲。
  document.addEventListener("click", function (event) {
    var link = event.target && event.target.closest ? event.target.closest('a[href*="lin.ee"], a[href*="line.me"]') : null;
    if (!link) return;
    if (link.classList.contains("js-line") || link.hasAttribute("data-v4-line-cta") || link.closest("#lineFallbackModal")) return;
    var isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!isMobile) return;

    event.preventDefault();
    var msg = link.getAttribute("data-line-message") || document.body.getAttribute("data-line-message") || "";
    var targetUrl = msg
      ? "https://line.me/R/oaMessage/" + encodeURIComponent(LINE_OA_ID) + "/?" + encodeURIComponent(msg)
      : (link.href || LINE_URL);
    if (msg && navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(msg); } catch (e) {}
    }
    var isInAppBrowser = isInAppBrowserUA();
    if (isInAppBrowser) {
      showLineFallbackModal(LINE_OA_ID, msg, targetUrl);
    } else {
      window.scheduleLineFallback(LINE_OA_ID, msg, targetUrl);
      window.location.href = targetUrl;
    }
  });

  // Mobile menu
  var t = document.querySelector(".nav-toggle");
  var m = document.getElementById("menu");
  if (t && m) {
    function closeMenu() {
      m.classList.remove("open");
      t.setAttribute("aria-expanded", "false");
    }
    t.addEventListener("click", function () {
      var open = m.classList.toggle("open");
      t.setAttribute("aria-expanded", String(open));
    });
    m.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", closeMenu);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && m.classList.contains("open")) {
        closeMenu();
        t.focus();
      }
    });
    document.addEventListener("click", function (event) {
      if (!event.target.closest(".nav")) closeMenu();
    });
    window.matchMedia("(max-width: 1080px)").addEventListener("change", closeMenu);
  }

  // A real fallback link remains usable for direct visits and without JavaScript.
  document.querySelectorAll("[data-back-link]").forEach(function (link) {
    var referrer;
    try { referrer = new URL(document.referrer); } catch (error) { return; }
    if (referrer.origin !== window.location.origin || referrer.pathname === window.location.pathname) return;
    link.href = referrer.href;
    link.addEventListener("click", function (event) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (window.history.length > 1) {
        event.preventDefault();
        window.history.back();
      }
    });
  });
});
