// =========================================================================
// SUPABASE BACKEND + AUTHENTICATION & UI CONTROLLER (BS-M301)
// Preserves all 120 questions, solutions, formulas, quizzes & mock tests
// Includes Admin-Only PYQ PDF Uploads (Everyone can View & Download)
// =========================================================================

// IMPORTANT: Put the exact email you use to sign in on your website here
const ADMIN_EMAIL = "YOUR_EMAIL_HERE@gmail.com";

const sbState = {
  user: null,
  isGuest: false,
  profile: null,
  progressMap: {},      // key: `${item_type}_${item_id}` -> { is_bookmarked, is_completed }
  quizHistory: [],      // registered user's saved quiz attempts from Supabase
  submissions: [],      // all approved submissions + user's own submissions
  comments: [],         // all comments joined with profile full_name
  pyqYearFilter: "ALL",
  pyqModuleFilter: "ALL",
  pyqMarksFilter: "ALL",
  pyqSearch: "",
  practiceSubMode: "QUESTIONS", // QUESTIONS | QUIZ | MOCK
  notesSubMode: "NOTES",        // NOTES | FORMULAS
  profileSubTab: "COMPLETED_Q"  // COMPLETED_Q | BOOKMARKED | COMPLETED_PYQ | QUIZ_HISTORY | CONTRIBUTIONS
};

function isRegisteredUser() {
  return Boolean(sbState.user && !sbState.user.is_anonymous);
}

function isAdminUser() {
  return Boolean(
    isRegisteredUser() &&
    sbState.user.email &&
    sbState.user.email.trim().toLowerCase() === ADMIN_EMAIL.trim().toLowerCase()
  );
}

// 1. INITIALIZE SUPABASE SESSION & AUTH LISTENER
async function initSupabaseApp() {
  if (typeof supabaseClient === "undefined") {
    console.error("supabaseClient not loaded. Check supabase-config.js");
    return;
  }

  buildFourTabShell();

  const { data: { session } } = await supabaseClient.auth.getSession();
  sbState.user = session?.user || null;
  sbState.isGuest = Boolean(sbState.user?.is_anonymous);

  supabaseClient.auth.onAuthStateChange(async (event, newSession) => {
    sbState.user = newSession?.user || null;
    sbState.isGuest = Boolean(sbState.user?.is_anonymous);

    if (event === "PASSWORD_RECOVERY") {
      openSupabaseAuthModal("RESET");
      return;
    }

    await loadAllBackendData();

    if (event === "SIGNED_IN" && isRegisteredUser()) {
      closeAuthModal();
      redirectToExistingDashboard();
      return;
    }

    renderCurrentFourTabView();
  });

  await loadAllBackendData();

  // If no active session exists yet, show the Sign In / Continue as Guest modal
  if (!sbState.user && !window.location.hash.includes("type=recovery")) {
    navigateFourTab("practice");
    openSupabaseAuthModal("LOGIN");
  } else if (isRegisteredUser()) {
    redirectToExistingDashboard();
  } else {
    navigateFourTab("practice");
  }
}

function redirectToExistingDashboard() {
  // Hide sub-switchers from the 4-tab bar and open the existing Student Dashboard view
  const pSw = document.getElementById("practiceSubSwitcher");
  const nSw = document.getElementById("notesSubSwitcher");
  if (pSw) pSw.classList.add("hidden");
  if (nSw) nSw.classList.add("hidden");

  document.querySelectorAll(".tab4-btn").forEach((btn) => {
    btn.className = "tab4-btn px-4 py-2 rounded-xl font-semibold text-xs sm:text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition";
  });

  if (typeof navigate === "function") {
    navigate("dashboard");
  } else {
    navigateFourTab("profile");
  }
}

async function loadAllBackendData() {
  // Fetch public approved submissions (handwritten answers, student notes & PYQ PDFs)
  const { data: subs } = await supabaseClient
    .from("submissions")
    .select("*, profiles(full_name, college_name)")
    .order("created_at", { ascending: false });
  sbState.submissions = subs || [];

  // Fetch public comments
  const { data: comms } = await supabaseClient
    .from("comments")
    .select("*, profiles(full_name)")
    .order("created_at", { ascending: true });
  sbState.comments = comms || [];

  if (isRegisteredUser()) {
    // Ensure profile exists & load it
    let { data: prof } = await supabaseClient
      .from("profiles")
      .select("*")
      .eq("id", sbState.user.id)
      .maybeSingle();

    if (!prof) {
      const defaultName = sbState.user.user_metadata?.full_name || (sbState.user.email ? sbState.user.email.split("@")[0] : "Student");
      const { data: inserted } = await supabaseClient
        .from("profiles")
        .upsert({ id: sbState.user.id, full_name: defaultName })
        .select("*")
        .maybeSingle();
      prof = inserted || { id: sbState.user.id, full_name: defaultName };
    }
    sbState.profile = prof;

    // Sync student name with existing dashboard state
    if (typeof appState !== "undefined") {
      appState.student = {
        name: prof.full_name || sbState.user.email,
        dept: prof.department || "B.Tech 3rd Sem"
      };
    }

    // Load personal bookmarks & completed items
    const { data: prog } = await supabaseClient
      .from("user_progress")
      .select("*");
    sbState.progressMap = {};
    appState.bookmarks.clear();
    appState.completed.clear();
    (prog || []).forEach((row) => {
      sbState.progressMap[`${row.item_type}_${row.item_id}`] = row;
      if (row.is_bookmarked) appState.bookmarks.add(row.item_id);
      if (row.is_completed) appState.completed.add(row.item_id);
    });

    // Load registered user's quiz history
    const { data: qHist } = await supabaseClient
      .from("quiz_history")
      .select("*")
      .order("created_at", { ascending: false });
    sbState.quizHistory = qHist || [];
    if (typeof appState !== "undefined" && sbState.quizHistory.length > 0) {
      appState.quizHistory = sbState.quizHistory.map((h) => ({
        date: new Date(h.created_at).toLocaleDateString(),
        score: `${h.score}/${h.total_questions}`,
        accuracy: h.accuracy
      }));
    }
  } else {
    sbState.profile = null;
    sbState.progressMap = {};
    sbState.quizHistory = [];
    if (typeof appState !== "undefined") {
      appState.student = sbState.isGuest ? { name: "Guest Student", dept: "Guest Mode" } : null;
    }
  }
  updateHeaderAuthButton();
}

function updateHeaderAuthButton() {
  const btn = document.getElementById("authBtn");
  if (!btn) return;

  if (isRegisteredUser()) {
    const fallback = sbState.user.email ? sbState.user.email.split("@")[0] : "Student";
    const name = sbState.profile?.full_name || fallback;
    btn.textContent = isAdminUser() ? `🛡️ ${name} (Admin)` : `👤 ${name}`;
    btn.onclick = () => redirectToExistingDashboard();
  } else if (sbState.isGuest) {
    btn.textContent = "🕵️ Guest Mode (Sign In)";
    btn.onclick = () => openSupabaseAuthModal("LOGIN");
  } else {
    btn.textContent = "Student Sign In";
    btn.onclick = () => openSupabaseAuthModal("LOGIN");
  }
}

// 2. BUILD THE 4 MAIN TABS UI SHELL & COMPLETE AUTH MODAL
function buildFourTabShell() {
  const nav = document.getElementById("mainNav");
  nav.innerHTML = `
    <button data-tab="practice" onclick="navigateFourTab('practice')" class="tab4-btn px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition">
      1. Practice Questions
    </button>
    <button data-tab="pyqs" onclick="navigateFourTab('pyqs')" class="tab4-btn px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition">
      2. PYQs
    </button>
    <button data-tab="profile" onclick="navigateFourTab('profile')" class="tab4-btn px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition">
      3. Your Profile
    </button>
    <button data-tab="notes" onclick="navigateFourTab('notes')" class="tab4-btn px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition">
      4. Notes
    </button>
    <button data-tab="dashboard" onclick="redirectToExistingDashboard()" class="tab4-btn px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition">
      5. Dashboard
    </button>
  `;

  // Brand click goes to Practice Questions
  const brand = document.querySelector("header .cursor-pointer");
  if (brand) brand.setAttribute("onclick", "navigateFourTab('practice')");

  // Inject PYQ view and Profile view containers into <main> if not present
  const mainEl = document.querySelector("main");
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

  // Complete Authentication Modal (Sign In, Register, Forgot Password, Reset Password, Guest Login)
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

      <!-- Mode Switcher (Hidden during Forgot/Reset Password) -->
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

      <!-- Divider & Guest Login -->
      <div id="guestLoginSection" class="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        <button type="button" onclick="handleGuestLogin()" id="sbGuestBtn"
          class="w-full py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs transition">
          🕵️ Continue as Guest (Practice, Quizzes & Notes)
        </button>
        <p class="text-[11px] text-center text-slate-400">
          Guests can access all practice questions, quizzes & notes. Register anytime to save progress and quiz history.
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

  const emailInput = document.getElementById("sbEmail");
  const passInput = document.getElementById("sbPassword");
  const confirmInput = document.getElementById("sbConfirmPassword");
  emailInput.required = !isReset;
  passInput.required = !isForgot;
  confirmInput.required = isReset;

  const titleEl = document.getElementById("sbAuthModalTitle");
  const passLabel = document.getElementById("sbPasswordLabel");
  const submitBtn = document.getElementById("sbAuthSubmitBtn");

  if (isLogin) {
    titleEl.textContent = "MAKAUT Student Sign In";
    passLabel.textContent = "Password";
    submitBtn.textContent = "Sign In & Go to Dashboard";
  } else if (isSignup) {
    titleEl.textContent = "Create Student Account";
    passLabel.textContent = "Password (min 6 characters)";
    submitBtn.textContent = "Register & Go to Dashboard";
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
  const okEl = document.getElementById("
