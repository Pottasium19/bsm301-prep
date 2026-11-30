// =========================================================================
// SUPABASE BACKEND + 4-SECTION NAVIGATION CONTROLLER (BS-M301)
// Optimized with parallel data loading & 4 clean sections:
// 1. Learn | 2. Practice | 3. Test | 4. My Progress
// =========================================================================

const sbState = {
  user: null,
  isGuest: false,
  profile: null,
  progressMap: {},
  quizHistory: [],
  submissions: [],
  comments: [],
  pyqYearFilter: "ALL",
  pyqModuleFilter: "ALL",
  pyqMarksFilter: "ALL",
  pyqSearch: "",
  activeSection: "learn",       // learn | practice | test | progress
  learnSubMode: "SYLLABUS",     // SYLLABUS | NOTES | FORMULAS
  practiceSubMode: "QUESTIONS", // QUESTIONS | PYQS | QUIZ
  progressSubMode: "DASHBOARD", // DASHBOARD | PROFILE
  profileSubTab: "COMPLETED_Q", // COMPLETED_Q | BOOKMARKED | COMPLETED_PYQ | QUIZ_HISTORY | CONTRIBUTIONS
  _initialized: false
};

function isRegisteredUser() {
  return Boolean(sbState.user && !sbState.user.is_anonymous);
}

// 1. INITIALIZE SUPABASE SESSION & AUTH LISTENER
async function initSupabaseApp() {
  if (typeof supabaseClient === "undefined") {
    console.error("supabaseClient not loaded. Check supabase-config.js");
    return;
  }

  buildFourSectionShell();
  syncLegacyNavigateBridge();

  const { data: { session } } = await supabaseClient.auth.getSession();
  sbState.user = session?.user || null;
  sbState.isGuest = Boolean(sbState.user?.is_anonymous);

  supabaseClient.auth.onAuthStateChange(async (event, newSession) => {
    // Skip redundant initial event so we don't fetch all 5 tables twice on page load
    if (event === "INITIAL_SESSION" && sbState._initialized) return;

    sbState.user = newSession?.user || null;
    sbState.isGuest = Boolean(sbState.user?.is_anonymous);

    if (event === "PASSWORD_RECOVERY") {
      openSupabaseAuthModal("RESET");
      return;
    }

    await loadAllBackendData();

    if (event === "SIGNED_IN" && isRegisteredUser()) {
      closeAuthModal();
      navigateSection("progress", "DASHBOARD");
      return;
    }

    renderCurrentSection();
  });

  await loadAllBackendData();
  sbState._initialized = true;

  if (!sbState.user && !window.location.hash.includes("type=recovery")) {
    navigateSection("learn", "SYLLABUS");
    openSupabaseAuthModal("LOGIN");
  } else if (isRegisteredUser()) {
    navigateSection("progress", "DASHBOARD");
  } else {
    navigateSection("learn", "SYLLABUS");
  }
}

// Keep internal index.html buttons (like "Explore All 120 Solved Questions", "Module Quiz", etc.)
// smoothly synced with the 4-section navigation bar.
function syncLegacyNavigateBridge() {
  if (typeof window.navigate !== "function" || window._legacyNavBridged) return;
  window._legacyNavBridged = true;
  const origNavigate = window.navigate;

  window.navigate = function (viewName) {
    if (viewName === "home") return navigateSection("learn", "SYLLABUS");
    if (viewName === "notes") return navigateSection("learn", "NOTES");
    if (viewName === "formulas") return navigateSection("learn", "FORMULAS");
    if (viewName === "bank") return navigateSection("practice", "QUESTIONS");
    if (viewName === "quiz") return navigateSection("practice", "QUIZ");
    if (viewName === "mock") return navigateSection("test");
    if (viewName === "dashboard") return navigateSection("progress", "DASHBOARD");
    origNavigate(viewName);
  };
}

// PARALLEL DATA LOADER (3x-4x faster than sequential queries)
async function loadAllBackendData() {
  const baseQueries = [
    supabaseClient
      .from("submissions")
      .select("*, profiles(full_name, college_name)")
      .order("created_at", { ascending: false }),
    supabaseClient
      .from("comments")
      .select("*, profiles(full_name)")
      .order("created_at", { ascending: true })
  ];

  if (isRegisteredUser()) {
    baseQueries.push(
      supabaseClient.from("profiles").select("*").eq("id", sbState.user.id).maybeSingle(),
      supabaseClient.from("user_progress").select("*"),
      supabaseClient.from("quiz_history").select("*").order("created_at", { ascending: false })
    );
  }

  const results = await Promise.all(baseQueries);
  sbState.submissions = results[0]?.data || [];
  sbState.comments = results[1]?.data || [];

  if (isRegisteredUser()) {
    let prof = results[2]?.data || null;
    if (!prof) {
      const defaultName =
        sbState.user.user_metadata?.full_name ||
        (sbState.user.email ? sbState.user.email.split("@")[0] : "Student");
      const { data: inserted } = await supabaseClient
        .from("profiles")
        .upsert({ id: sbState.user.id, full_name: defaultName })
        .select("*")
        .maybeSingle();
      prof = inserted || { id: sbState.user.id, full_name: defaultName };
    }
    sbState.profile = prof;

    if (typeof appState !== "undefined") {
      appState.student = {
        name: prof.full_name || sbState.user.email,
        dept: prof.department || "B.Tech 3rd Sem"
      };
    }

    const prog = results[3]?.data || [];
    sbState.progressMap = {};
    appState.bookmarks.clear();
    appState.completed.clear();
    prog.forEach((row) => {
      sbState.progressMap[`${row.item_type}_${row.item_id}`] = row; if (row.is_bookmarked) appState.bookmarks.add(row.item_id); if (row.is_completed) appState.completed.add(row.item_id); });  sbState.quizHistory = results[4]?.data \vert{}\vert{} []; if (typeof appState !== "undefined" && sbState.quizHistory.length > 0) { appState.quizHistory = sbState.quizHistory.map((h) => ({ date: new Date(h.created_at).toLocaleDateString(), score: `${h.score}/${h.total_questions}`, accuracy: h.accuracy })); } } else { sbState.profile = null; sbState.progressMap = {}; sbState.quizHistory = []; if (typeof appState !== "undefined") { appState.student = sbState.isGuest ? { name: "Guest Student", dept: "Guest Mode" } : null; } }  updateHeaderAuthButton(); }  function updateHeaderAuthButton() { const btn = document.getElementById("authBtn"); if (!btn) return;  if (isRegisteredUser()) { const fallback = sbState.user.email ? sbState.user.email.split("@")[0] : "Student"; const name = sbState.profile?.full_name \vert{}\vert{} fallback; btn.textContent = `👤 ${name}`;
    btn.onclick = () => navigateSection("progress", "PROFILE");
  } else if (sbState.isGuest) {
    btn.textContent = "Guest Mode (Sign In)";
    btn.onclick = () => openSupabaseAuthModal("LOGIN");
  } else {
    btn.textContent = "Student Sign In";
    btn.onclick = () => openSupabaseAuthModal("LOGIN");
  }
}

// 2. BUILD THE 4-SECTION NAVIGATION SHELL & AUTH MODAL
function buildFourSectionShell() {
  const nav = document.getElementById("mainNav");
  nav.innerHTML = `
    <button data-tab="learn" onclick="navigateSection('learn')" class="tab4-btn px-4 py-2 rounded-lg font-semibold text-xs sm:text-sm transition">
      Learn
    </button>
    <button data-tab="practice" onclick="navigateSection('practice')" class="tab4-btn px-4 py-2 rounded-lg font-semibold text-xs sm:text-sm transition">
      Practice
    </button>
    <button data-tab="test" onclick="navigateSection('test')" class="tab4-btn px-4 py-2 rounded-lg font-semibold text-xs sm:text-sm transition">
      Test
    </button>
    <button data-tab="progress" onclick="navigateSection('progress')" class="tab4-btn px-4 py-2 rounded-lg font-semibold text-xs sm:text-sm transition">
      My Progress
    </button>
  `;

  const brand = document.querySelector("header .cursor-pointer");
  if (brand) brand.setAttribute("onclick", "navigateSection('learn', 'SYLLABUS')");

  const mainEl = document.querySelector("main");

  // Single clean sub-navigation bar shared across sections
  if (!document.getElementById("sectionSubSwitcher")) {
    const subBar = document.createElement("div");
    subBar.id = "sectionSubSwitcher";
    subBar.className = "hidden mb-5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-2.5 rounded-2xl border border-slate-200 dark:border-slate-800";
    mainEl.prepend(subBar);
  }

  if (!document.getElementById("view-pyqs")) {
    const pyqSec = document.createElement("section");
    pyqSec.id = "view-pyqs";
    pyqSec.className = "app-view hidden space-y-5";
    mainEl.appendChild(pyqSec);
  }
  if (!document.getElementById("view-profile")) {
    const profSec = document.createElement("section");
    profSec.id = "view-profile";
    profSec.className = "app-view hidden space-y-6";
    mainEl.appendChild(profSec);
  }

  // Complete Authentication Modal
  const authModal = document.getElementById("authModal");
  authModal.innerHTML = `
    <div class="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h3 id="sbAuthModalTitle" class="font-extrabold text-base text-slate-900 dark:text-white">MAKAUT Student Account</h3>
          <p class="text-[11px] text-slate-500">Sign in to sync progress, or continue freely as a Guest.</p>
        </div>
        <button onclick="closeAuthModal()" class="text-slate-400 hover:text-slate-700 font-bold text-sm">✕</button>
      </div>

      <div id="sbAuthModeTabs" class="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold">
        <button type="button" id="tabLoginMode" onclick="switchAuthTab('LOGIN')" class="py-1.5 rounded-lg bg-white dark:bg-slate-900 text-indigo-600 shadow-sm">Sign In</button>
        <button type="button" id="tabSignupMode" onclick="switchAuthTab('SIGNUP')" class="py-1.5 rounded-lg text-slate-600 dark:text-slate-300">Create Account</button>
      </div>

      <form id="sbAuthForm" onsubmit="handleSupabaseAuthSubmit(event)" class="space-y-3">
        <input type="hidden" id="sbAuthMode" value="LOGIN" />

        <div id="signupNameGroup" class="hidden">
          <label class="block text-xs font-semibold mb-1">Full Name</label>
          <input id="sbFullName" type="text" placeholder="e.g., Ananya Sen"
            class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs" />
        </div>

        <div id="sbEmailGroup">
          <label class="block text-xs font-semibold mb-1">Email Address</label>
          <input id="sbEmail" type="email" placeholder="student@example.com"
            class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs" />
        </div>

        <div id="sbPasswordGroup">
          <div class="flex items-center justify-between mb-1">
            <label id="sbPasswordLabel" class="block text-xs font-semibold">Password (min 6 characters)</label>
            <button type="button" id="forgotPasswordLink" onclick="switchAuthTab('FORGOT')"
              class="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
              Forgot password?
            </button>
          </div>
          <input id="sbPassword" type="password" minlength="6" placeholder="••••••••"
            class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs" />
        </div>

        <div id="sbConfirmPasswordGroup" class="hidden">
          <label class="block text-xs font-semibold mb-1">Confirm New Password</label>
          <input id="sbConfirmPassword" type="password" minlength="6" placeholder="••••••••"
            class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs" />
        </div>

        <p id="sbAuthError" class="hidden text-xs text-rose-600 font-semibold"></p>
        <p id="sbAuthSuccess" class="hidden text-xs text-emerald-600 font-semibold"></p>

        <button type="submit" id="sbAuthSubmitBtn" class="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition">
          Sign In
        </button>

        <div id="backToLoginRow" class="hidden text-center">
          <button type="button" onclick="switchAuthTab('LOGIN')" class="text-xs font-semibold text-slate-500 hover:text-indigo-600">
            ← Back to Sign In
          </button>
        </div>
      </form>

      <div id="guestLoginSection" class="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        <button type="button" onclick="handleGuestLogin()" id="sbGuestBtn"
          class="w-full py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs transition">
          Continue as Guest (Learn, Practice & Notes)
        </button>
        <p class="text-[11px] text-center text-slate-400">
          Guests can access all syllabus notes, practice questions & quizzes. Sign in anytime to save progress.
        </p>
      </div>
    </div>
  `;
}

function openSupabaseAuthModal(mode = "LOGIN") {
  switchAuthTab(mode);
  document.getElementById("authModal").classList.remove("hidden");
}

function switchAuthTab(mode) {
  document.getElementById("sbAuthMode").value = mode;
  const errEl = document.getElementById("sbAuthError");
  const okEl = document.getElementById("sbAuthSuccess");
  errEl.classList.add("hidden");
  okEl.classList.add("hidden");

  const isLogin = mode === "LOGIN";
  const isSignup = mode === "SIGNUP";
  const isForgot = mode === "FORGOT";
  const isReset = mode === "RESET";

  document.getElementById("sbAuthModeTabs").classList.toggle("hidden", isForgot || isReset);
  document.getElementById("signupNameGroup").classList.toggle("hidden", !isSignup);
  document.getElementById("sbEmailGroup").classList.toggle("hidden", isReset);
  document.getElementById("sbPasswordGroup").classList.toggle("hidden", isForgot);
  document.getElementById("sbConfirmPasswordGroup").classList.toggle("hidden", !isReset);
  document.getElementById("forgotPasswordLink").classList.toggle("hidden", !isLogin);
  document.getElementById("backToLoginRow").classList.toggle("hidden", !isForgot);
  document.getElementById("guestLoginSection").classList.toggle("hidden", isReset);

  document.getElementById("sbEmail").required = !isReset;
  document.getElementById("sbPassword").required = !isForgot;
  document.getElementById("sbConfirmPassword").required = isReset;

  const titleEl = document.getElementById("sbAuthModalTitle");
  const passLabel = document.getElementById("sbPasswordLabel");
  const submitBtn = document.getElementById("sbAuthSubmitBtn");

  if (isLogin) {
    titleEl.textContent = "MAKAUT Student Sign In";
    passLabel.textContent = "Password";
    submitBtn.textContent = "Sign In & Go to My Progress";
  } else if (isSignup) {
    titleEl.textContent = "Create Student Account";
    passLabel.textContent = "Password (min 6 characters)";
    submitBtn.textContent = "Register & Go to My Progress";
  } else if (isForgot) {
    titleEl.textContent = "Reset Your Password";
    submitBtn.textContent = "Send Password Reset Link";
  } else if (isReset) {
    titleEl.textContent = "Set New Password";
    passLabel.textContent = "New Password (min 6 characters)";
    submitBtn.textContent = "Update Password";
  }

  document.getElementById("tabLoginMode").className = isLogin
    ? "py-1.5 rounded-lg bg-white dark:bg-slate-900 text-indigo-600 shadow-sm"
    : "py-1.5 rounded-lg text-slate-600 dark:text-slate-300";
  document.getElementById("tabSignupMode").className = isSignup
    ? "py-1.5 rounded-lg bg-white dark:bg-slate-900 text-indigo-600 shadow-sm"
    : "py-1.5 rounded-lg text-slate-600 dark:text-slate-300";
}

async function handleSupabaseAuthSubmit(e) {
  e.preventDefault();
  const mode = document.getElementById("sbAuthMode").value;
  const email = document.getElementById("sbEmail").value.trim();
  const password = document.getElementById("sbPassword").value;
  const confirmPassword = document.getElementById("sbConfirmPassword").value;
  const fullName = document.getElementById("sbFullName").value.trim();
  const errEl = document.getElementById("sbAuthError");
  const okEl = document.getElementById("sbAuthSuccess");
  const submitBtn = document.getElementById("sbAuthSubmitBtn");

  errEl.classList.add("hidden");
  okEl.classList.add("hidden");
  submitBtn.disabled = true;

  try {
    if (mode === "SIGNUP") {
      if (sbState.isGuest) await supabaseClient.auth.signOut();
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName || email.split("@")[0] } }
      });
      if (error) throw error;

      if (data.session) {
        closeAuthModal();
        showToast("Account created & signed in!");
        navigateSection("progress", "DASHBOARD");
      } else {
        okEl.textContent = "Account created! Please check your email inbox to confirm, then sign in.";
        okEl.classList.remove("hidden");
      }
    } else if (mode === "LOGIN") {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      closeAuthModal();
      showToast("Signed in successfully!");
      navigateSection("progress", "DASHBOARD");
    } else if (mode === "FORGOT") {
      const redirectUrl = window.location.origin + window.location.pathname;
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl });
      if (error) throw error;
      okEl.textContent = "Password reset link sent! Check your email inbox (and spam folder).";
      okEl.classList.remove("hidden");
    } else if (mode === "RESET") {
      if (password !== confirmPassword) throw new Error("Passwords do not match.");
      const { error } = await supabaseClient.auth.updateUser({ password });
      if (error) throw error;
      closeAuthModal();
      showToast("Password updated successfully!");
      navigateSection("progress", "DASHBOARD");
    }
  } catch (err) {
    errEl.textContent = err.message || "Authentication failed.";
    errEl.classList.remove("hidden");
  } finally {
    submitBtn.disabled = false;
  }
}

async function handleGuestLogin() {
  const errEl = document.getElementById("sbAuthError");
  const guestBtn = document.getElementById("sbGuestBtn");
  errEl.classList.add("hidden");
  guestBtn.disabled = true;
  guestBtn.textContent = "Starting Guest Session...";

  try {
    if (!sbState.user) {
      const { error } = await supabaseClient.auth.signInAnonymously();
      if (error) throw error;
    }
    closeAuthModal();
    showToast("Guest mode active!");
    navigateSection("learn", "SYLLABUS");
  } catch (err) {
    errEl.textContent = "Guest sign-in failed: " + err.message;
    errEl.classList.remove("hidden");
  } finally {
    guestBtn.disabled = false;
    guestBtn.textContent = "Continue as Guest (Learn, Practice & Notes)";
  }
}

async function signOutSupabase() {
  await supabaseClient.auth.signOut();
  sbState.user = null;
  sbState.isGuest = false;
  sbState.profile = null;
  sbState.progressMap = {};
  sbState.quizHistory = [];
  if (typeof appState !== "undefined") {
    appState.student = null;
    appState.bookmarks.clear();
    appState.completed.clear();
  }
  updateHeaderAuthButton();
  showToast("Signed out.");
  navigateSection("learn", "SYLLABUS");
  openSupabaseAuthModal("LOGIN");
}

// 3. 4-SECTION NAVIGATION CONTROLLER
function navigateSection(section, subMode = null) {
  sbState.activeSection = section;
  if (section === "learn" && subMode) sbState.learnSubMode = subMode;
  if (section === "practice" && subMode) sbState.practiceSubMode = subMode;
  if (section === "progress" && subMode) sbState.progressSubMode = subMode;

  document.querySelectorAll(".app-view").forEach((el) => el.classList.add("hidden"));

  document.querySelectorAll(".tab4-btn").forEach((btn) => {
    const active = btn.getAttribute("data-tab") === section;
    btn.className = active
      ? "tab4-btn px-4 py-2 rounded-lg font-semibold text-xs sm:text-sm bg-indigo-600 text-white transition"
      : "tab4-btn px-4 py-2 rounded-lg font-medium text-xs sm:text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition";
  });

  renderCurrentSection();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderCurrentSection() {
  const sec = sbState.activeSection;
  if (sec === "learn") renderLearnSection();
  if (sec === "practice") renderPracticeSection();
  if (sec === "test") renderTestSection();
  if (sec === "progress") renderProgressSection();
}

// =========================================================================
// SECTION 1: LEARN (Syllabus & Modules • Topic Notes • Formula Book)
// =========================================================================
function renderLearnSection() {
  const subBar = document.getElementById("sectionSubSwitcher");
  subBar.classList.remove("hidden");
  subBar.innerHTML = `
    <div class="flex flex-wrap items-center gap-1.5">
      <button onclick="navigateSection('learn', 'SYLLABUS')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${sbState.learnSubMode === 'SYLLABUS' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        Syllabus & Modules
      </button>
      <button onclick="navigateSection('learn', 'NOTES')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${sbState.learnSubMode === 'NOTES' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        Topic Notes & Student PDFs
      </button>
      <button onclick="navigateSection('learn', 'FORMULAS')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${sbState.learnSubMode === 'FORMULAS' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        Formula Book
      </button>
    </div>
    <span class="text-xs text-slate-500">6 Modules • 50 Syllabus Topics</span>
  `;

  if (sbState.learnSubMode === "SYLLABUS") {
    document.getElementById("view-home").classList.remove("hidden");
    renderHome();
    return;
  }

  if (sbState.learnSubMode === "FORMULAS") {
    document.getElementById("view-formulas").classList.remove("hidden");
    renderFormulaBook();
    return;
  }

  document.getElementById("view-notes").classList.remove("hidden");
  renderTopicNotesView();
  appendTopicNoteUploadsAndComments();
}

function appendTopicNoteUploadsAndComments() {
  const topicKey = `${appState.activeNoteModule}:${appState.activeNoteTopic}`;
  const noteSubs = sbState.submissions.filter((s) => s.item_type === "note" && s.item_id === topicKey);
  const noteComms = sbState.comments.filter((c) => c.item_type === "note" && c.item_id === topicKey);

  const article = document.getElementById("topicNoteContent");
  const extraBox = document.createElement("div");
  extraBox.className = "pt-5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs";
  extraBox.innerHTML = `
    <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
      <h4 class="font-bold text-slate-900 dark:text-white">Student-Contributed Notes & PDFs (${noteSubs.length})</h4>${noteSubs.length === 0
        ? `<p class="text-slate-400">No student notes uploaded for this topic yet.</p>`
        : noteSubs.map((s) => `
          <div class="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
            <div>
              <a href="${s.file_url}" target="_blank" class="font-bold text-indigo-600 hover:underline">📎 ${s.title || "Student Note PDF"}</a>
              <div class="text-[11px] text-slate-400">by ${s.profiles?.full_name || "Student"}</div>
            </div>
            ${isRegisteredUser() && sbState.user.id === s.user_id
              ? `<button onclick="deleteSubmission('${s.id}', '${s.file_path}')" class="text-rose-600 font-semibold hover:underline">Delete</button>`
              : ""}
          </div>
        `).join("")}
      <form onsubmit="handleFileSubmission(event, 'note', '${topicKey.replace(/'/g, "\\'")}')" class="space-y-2 pt-1">
        <input type="text" name="noteTitle" required placeholder="Note title (e.g., Handwritten Formula Summary)"
          class="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs" />
        <div class="flex gap-2">
          <input type="file" name="uploadFile" accept="application/pdf,image/jpeg,image/png" required class="text-[11px] flex-1" />
          <button type="submit" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">Upload</button>
        </div>
      </form>
    </div>

    <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
      <h4 class="font-bold text-slate-900 dark:text-white">Topic Discussion (${noteComms.length})</h4>
      <div class="space-y-1.5 max-h-40 overflow-y-auto">
        ${noteComms.length === 0
          ? `<p class="text-slate-400">No comments on this topic yet.</p>`
          : noteComms.map((c) => `
            <div class="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-2">
              <div>
                <span class="font-bold text-indigo-600">${c.profiles?.full_name || "Student"}:</span> ${c.content}
              </div>
              ${isRegisteredUser() && sbState.user.id === c.user_id
                ? `<button onclick="deleteComment('${c.id}')" class="text-rose-500 text-[11px] shrink-0">✕</button>`
                : ""}
            </div>
          `).join("")}
      </div>
      <form onsubmit="handlePostComment(event, 'note', '${topicKey.replace(/'/g, "\\'")}')" class="flex gap-2 pt-1">
        <input type="text" name="commentText" required placeholder="Comment on this note..."
          class="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs" />
        <button type="submit" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">Post</button>
      </form>
    </div>
  `;
  article.appendChild(extraBox);
}

// =========================================================================
// SECTION 2: PRACTICE (Question Bank • MAKAUT PYQs • Interactive Quizzes)
// =========================================================================
function renderPracticeSection() {
  const subBar = document.getElementById("sectionSubSwitcher");
  subBar.classList.remove("hidden");
  subBar.innerHTML = `
    <div class="flex flex-wrap items-center gap-1.5">
      <button onclick="navigateSection('practice', 'QUESTIONS')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${sbState.practiceSubMode === 'QUESTIONS' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        Question Bank (120)
      </button>
      <button onclick="navigateSection('practice', 'PYQS')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${sbState.practiceSubMode === 'PYQS' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        MAKAUT PYQs (2022–2026)
      </button>
      <button onclick="navigateSection('practice', 'QUIZ')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${sbState.practiceSubMode === 'QUIZ' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        Interactive Quizzes
      </button>
    </div>
    <span class="text-xs text-slate-500">
      ${sbState.isGuest ? "Guest Mode • Sign in to save bookmarks & history" : "Cloud sync active"}
    </span>
  `;

  if (sbState.practiceSubMode === "PYQS") {
    renderPyqView();
    return;
  }

  if (sbState.practiceSubMode === "QUIZ") {
    document.getElementById("view-quiz").classList.remove("hidden");
    return;
  }

  const bankView = document.getElementById("view-bank");
  bankView.classList.remove("hidden");

  const practiceCats = [
    { id: "ALL", label: "All Questions (120)" },
    { id: "Model", label: "Model Set (14)" },
    { id: "Assignment", label: "Assignment 2026–27 (18)" },
    { id: "PRACTICE", label: "Additional Practice (6)" },
    { id: "Numerical", label: "Numerical" },
    { id: "Conceptual", label: "Conceptual" },
    { id: "MCQ", label: "MCQs" }
  ];

  document.getElementById("bankCategoryTabs").innerHTML = practiceCats.map((c) => {
    const active = appState.bankCategory === c.id;
    return `<button onclick="setBankCategory('${c.id}')" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${active ? "bg-indigo-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"}">${c.label}</button>`; }).join("");  const filtered = getFilteredBankQuestions(); document.getElementById("bankResultCount").textContent = filtered.length; document.getElementById("bankCompletedBadge").textContent = appState.completed.size; document.getElementById("bankBookmarkBadge").textContent = appState.bookmarks.size;  const listEl = document.getElementById("bankQuestionList"); listEl.innerHTML = filtered.map((q) => renderEnhancedQuestionCard(q, "practice")).join(""); renderKaTeX(listEl); }  function renderPyqView() { const pyqSec = document.getElementById("view-pyqs"); pyqSec.classList.remove("hidden");  const pyqPool = EXISTING_QUESTION_BANK.filter((q) => q.source.startsWith("PYQ")); const years = ["ALL", "2025-26", "2024-25", "2023-24", "2022-23"];  const filteredPyqs = pyqPool.filter((q) => { if (sbState.pyqYearFilter !== "ALL" && q.year !== sbState.pyqYearFilter) return false; if (sbState.pyqModuleFilter !== "ALL" && q.moduleId !== sbState.pyqModuleFilter) return false; if (sbState.pyqMarksFilter !== "ALL" && String(q.marks) !== sbState.pyqMarksFilter) return false; if (sbState.pyqSearch) { const hay = `${q.id} ${q.topic}${q.questionHtml}`.toLowerCase();
      if (!hay.includes(sbState.pyqSearch)) return false;
    }
    return true;
  });

  pyqSec.innerHTML = `
    <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-lg font-extrabold text-slate-900 dark:text-white">MAKAUT BS-M301 Previous Year Questions</h2>
          <p class="text-xs text-slate-500">All 88 official university PYQs (2022–2026) with verified solutions, handwritten uploads & discussions.</p>
        </div>
        <span class="px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-xs font-bold">
          Showing ${filteredPyqs.length} of${pyqPool.length} PYQs
        </span>
      </div>

      <div class="flex flex-wrap gap-2">
        ${years.map((yr) => ` <button onclick="sbState.pyqYearFilter='${yr}'; renderPyqView();" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${sbState.pyqYearFilter === yr ? "bg-indigo-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"}"> ${yr === "ALL" ? "All Years (88)" : `PYQ ${yr} (22)`}
          </button>
        `).join("")}
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select onchange="sbState.pyqModuleFilter=this.value; renderPyqView();" class="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium">
          <option value="ALL">All 6 Modules</option>
          ${MODULES.map((m) => `<option value="${m.id}" ${sbState.pyqModuleFilter === m.id ? "selected" : ""}>${m.code}: ${m.title}</option>`).join("")}
        </select>
        <select onchange="sbState.pyqMarksFilter=this.value; renderPyqView();" class="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium">
          <option value="ALL">All Marks (1M, 5M, 15M)</option>
          <option value="1" ${sbState.pyqMarksFilter === "1" ? "selected" : ""}>Group A — 1 Mark</option>
          <option value="5" ${sbState.pyqMarksFilter === "5" ? "selected" : ""}>Group B — 5 Marks</option>
          <option value="15" ${sbState.pyqMarksFilter === "15" ? "selected" : ""}>Group C — 15 Marks</option>
        </select>
        <input type="text" value="${sbState.pyqSearch}" oninput="sbState.pyqSearch=this.value.toLowerCase(); renderPyqView();"
          placeholder="Search PYQs..." class="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text
