/* United World Earth — membership.
   One shared file for the member surfaces: the header member status, the
   homepage entrance and join invitation where a page carries one, the
   Join page's join / sign-in / member area, and removal requests.

   Privacy, in plain terms:
   - Passwords are handled ONLY by Supabase Auth. This file passes them to the
     sign-in service and never stores, logs or sends them anywhere else.
   - The member roll (uwe_members) is insert-only from this site: the site can
     add a member, it can never read the list back.
   - Membership only: this file contains no payment, reward, balance, or
     asset-transfer machinery. */
(function () {
  "use strict";

  var SB_URL = "https://ybfqhbbpntfsvzkixrmd.supabase.co";
  var SB_KEY = "sb_publishable_eql-gimqJiKlIG7jFeb5ew_uw_QuQa1"; /* publishable key — the same one the fleet's pages carry */
  var CONSENT_VERSION = "uwe-1.0";

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function normEmail(v) { return String(v || "").trim().toLowerCase(); }
  function sGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  /* ---------- state ---------- */
  var sb = null;
  var session = null;

  function client() {
    if (sb) { return sb; }
    if (!window.supabase || !window.supabase.createClient) { return null; }
    try {
      sb = window.supabase.createClient(SB_URL, SB_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
    } catch (e) { sb = null; }
    return sb;
  }
  /* ---------- header member chip (every page) ---------- */
  function renderChip() {
    var chip = $("member-chip");
    if (chip) { chip.innerHTML = ""; chip.style.display = "none"; }
    var nav = document.querySelector(".main-nav");
    if (!nav) { return; }
    var box = $("menu-member");
    if (!box) {
      box = document.createElement("div");
      box.className = "menu-member";
      box.id = "menu-member";
      nav.appendChild(box);
    }
    if (session && session.user) {
      box.innerHTML = "<span>Signed in as " + esc(session.user.email) + "</span>" +
        '<a href="join.html">Membership</a>' +
        '<button type="button" class="chip-btn" id="menu-signout">Sign out</button>';
      var b = $("menu-signout");
      if (b) { b.addEventListener("click", signOut); }
    } else {
      box.innerHTML = '<span>United World Earth membership is free.</span>' +
        '<a href="join.html">Join</a><a href="join.html">Sign in</a>';
    }
  }

  /* ---------- the member roll (insert-only) ---------- */
  function addToRoll(user) {
    var c = client();
    if (!c || !user) { return Promise.resolve(); }
    return c.from("uwe_members").insert({
      email: normEmail(user.email),
      auth_user_id: user.id,
      consent_given: true,
      consent_version: CONSENT_VERSION
    }).then(function () { /* duplicates are quietly skipped by the database */ },
            function () { /* the roll may not be connected yet; the account is real regardless */ });
  }

  /* ---------- auth: join / sign in / sign out ---------- */
  function authErrorText(err, mode) {
    var m = String((err && err.message) || err || "");
    if (/already registered|already been registered/i.test(m)) {
      return "This email is already a member — sign in instead.";
    }
    if (/invalid login credentials/i.test(m)) {
      return "That email and password don't match. Check them and try again — or join if you're new.";
    }
    if (/password should be at least/i.test(m)) { return m; }
    if (/unable to validate email|invalid format/i.test(m)) {
      return "That does not look like an email address. Please check it, for example name@example.com.";
    }
    return mode === "join" ? "We could not create the account just now. Please check your connection and try again." :
      "We could not sign you in just now. Please check your connection and try again.";
  }
  function wireJoin(ids) {
    var form = $(ids.form); if (!form) { return; }
    var emailEl = $(ids.email), pwEl = $(ids.password), nameEl = ids.name ? $(ids.name) : null,
        consentEl = $(ids.consent), status = $(ids.status), busy = false;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (busy) { return; }
      var email = normEmail(emailEl.value), pw = pwEl.value;
      status.textContent = "";
      if (!EMAIL_RE.test(email)) { status.textContent = "Please add a valid email address — it is your login."; emailEl.focus(); return; }
      if (!pw) { status.textContent = "Please choose a password."; pwEl.focus(); return; }
      if (!consentEl.checked) { status.textContent = "Please tick the consent line to join, or leave without joining."; consentEl.focus(); return; }
      var c = client();
      if (!c) { status.textContent = "The sign-in service could not be reached. Please try again in a moment."; return; }
      busy = true;
      var opts = { email: email, password: pw };
      if (nameEl && nameEl.value.trim()) { opts.options = { data: { display_name: nameEl.value.trim() } }; }
      c.auth.signUp(opts).then(function (res) {
        busy = false;
        if (res.error) { status.textContent = authErrorText(res.error, "join"); return; }
        var user = res.data && res.data.user;
        if (user && user.identities && user.identities.length === 0) {
          status.textContent = "This email is already a member — sign in instead.";
          return;
        }
        addToRoll(user).then(function () {
          if (res.data && res.data.session) {
            status.textContent = "Welcome to United World Earth — you're a member and signed in.";
          } else {
            status.textContent = "Your account is created. Check your email to confirm it, then sign in — your email is your login.";
          }
          form.reset();
        });
      }, function (err) { busy = false; status.textContent = authErrorText(err, "join"); });
    });
  }
  function wireSignIn(ids) {
    var form = $(ids.form); if (!form) { return; }
    var emailEl = $(ids.email), pwEl = $(ids.password), status = $(ids.status), busy = false;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (busy) { return; }
      var email = normEmail(emailEl.value), pw = pwEl.value;
      status.textContent = "";
      if (!EMAIL_RE.test(email)) { status.textContent = "Please add the email address you joined with."; emailEl.focus(); return; }
      if (!pw) { status.textContent = "Please add your password."; pwEl.focus(); return; }
      var c = client();
      if (!c) { status.textContent = "The sign-in service could not be reached. Please try again in a moment."; return; }
      busy = true;
      c.auth.signInWithPassword({ email: email, password: pw }).then(function (res) {
        busy = false;
        if (res.error) { status.textContent = authErrorText(res.error, "signin"); return; }
        status.textContent = "Signed in. Welcome back.";
        form.reset();
        if (res.data && res.data.user) { addToRoll(res.data.user); }
      }, function (err) { busy = false; status.textContent = authErrorText(err, "signin"); });
    });
  }
  function signOut() {
    var c = client();
    if (!c) { return; }
    c.auth.signOut().then(function () { window.location.reload(); });
  }

  /* ---------- signed-in / signed-out surfaces ---------- */
  function renderSession() {
    renderChip();
    var askPanel = $("ask-panel");
    if (askPanel) {
      var joinWrap = $("ask-join-wrap"), memberWrap = $("ask-member-wrap");
      if (session) {
        askPanel.hidden = false;
        if (joinWrap) { joinWrap.hidden = true; }
        if (memberWrap) {
          memberWrap.hidden = false;
          var em = $("ask-member-email");
          if (em) { em.textContent = session.user.email; }
        }
      } else if (joinWrap && memberWrap) {
        memberWrap.hidden = true; joinWrap.hidden = false;
      }
    }
    var area = $("member-area"), forms = $("auth-forms");
    if (area && forms) {
      if (session) {
        area.hidden = false; forms.hidden = true;
        var me = $("m-email"); if (me) { me.textContent = session.user.email; }
        var nm = $("m-name");
        if (nm) {
          var dn = session.user.user_metadata && session.user.user_metadata.display_name;
          nm.textContent = dn ? "Welcome, " + dn + "." : "Welcome.";
        }
      } else { area.hidden = true; forms.hidden = false; }
    }
  }

  /* ---------- homepage: logo entrance + the ask ---------- */
  function initIntro() {
    var intro = $("intro");
    var askPanel = $("ask-panel");
    function showAsk() {
      if (!askPanel || session) { if (askPanel) { renderSession(); } return; }
      if (sGet("uweAskDismissed")) { askPanel.hidden = true; return; }
      askPanel.hidden = false;
    }
    var notnow = $("ask-notnow");
    if (notnow) {
      notnow.addEventListener("click", function () {
        sSet("uweAskDismissed", "1");
        if (askPanel) { askPanel.hidden = true; }
      });
    }
    var memberClose = $("ask-member-close");
    if (memberClose) {
      memberClose.addEventListener("click", function () { if (askPanel) { askPanel.hidden = true; } });
    }
    if (!intro) { showAsk(); return; }
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || sGet("uweIntroSeen")) { intro.hidden = true; showAsk(); return; }
    intro.hidden = false;
    var finished = false;
    function finish() {
      if (finished) { return; }
      finished = true;
      sSet("uweIntroSeen", "1");
      intro.classList.add("done");
      setTimeout(function () { intro.hidden = true; }, 650);
      showAsk();
    }
    setTimeout(finish, 3400);
    intro.addEventListener("click", finish);
    var skip = $("intro-skip");
    if (skip) { skip.addEventListener("click", function (ev) { ev.stopPropagation(); finish(); }); }
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") { finish(); } });
  }

  /* ---------- removal requests (the project's established table) ---------- */
  function wireRemoval() {
    var form = $("removal-form"); if (!form) { return; }
    var emailEl = $("r-email"), status = $("r-status"), busy = false;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (busy) { return; }
      var email = normEmail(emailEl.value);
      if (!EMAIL_RE.test(email)) { status.textContent = "Please add the email address you joined with."; emailEl.focus(); return; }
      busy = true;
      fetch(SB_URL + "/rest/v1/owu_removal_requests", {
        method: "POST",
        headers: {
          "apikey": SB_KEY, "Authorization": "Bearer " + SB_KEY,
          "Content-Type": "application/json", "Prefer": "return=minimal"
        },
        body: JSON.stringify({ email: email })
      }).then(function (r) {
        busy = false;
        if (r.ok) {
          status.textContent = "Your removal request has been received. If that address is on the roll, it will be removed.";
          form.reset();
        } else {
          status.textContent = "The request could not be sent just now. Please try again in a moment.";
        }
      }).catch(function () {
        busy = false;
        status.textContent = "The request could not be sent just now. Please try again in a moment.";
      });
    });
  }

  /* ---------- wire everything ---------- */
  wireJoin({ form: "ask-form", email: "ask-email", password: "ask-password", consent: "ask-consent", status: "ask-status" });
  wireJoin({ form: "join-form", email: "j-email", password: "j-password", name: "j-name", consent: "j-consent", status: "j-status" });
  wireSignIn({ form: "signin-form", email: "s-email", password: "s-password", status: "s-status" });
  wireRemoval();
  var so = $("m-signout"); if (so) { so.addEventListener("click", signOut); }
  var aso = $("ask-signout"); if (aso) { aso.addEventListener("click", signOut); }

  var c0 = client();
  if (c0) {
    c0.auth.getSession().then(function (res) {
      session = (res.data && res.data.session) || null;
      renderSession();
      initIntro();
    });
    c0.auth.onAuthStateChange(function (_event, sess) {
      session = sess || null;
      renderSession();
    });
  } else {
    renderSession();
    initIntro();
  }
})();
