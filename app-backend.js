// =========================================================================
// SUPABASE BACKEND + 4-TAB UI CONTROLLER (BS-M301)
// Preserves all 120 questions, solutions, formulas, quizzes & mock tests
// =========================================================================

const sbState = {
  user: null,
  profile: null,
  progressMap: {},      // key: `${item_type}_${item_id}` -> { is_bookmarked, is_completed }
  submissions: [],      // all approved submissions + user's own submissions
  comments: [],         // all comments joined with profile full_name
  pyqYearFilter: "ALL",
  pyqModuleFilter: "ALL",
  pyqMarksFilter: "ALL",
  pyqSearch: "",
  practiceSubMode: "QUESTIONS", // QUESTIONS | QUIZ | MOCK
  notesSubMode: "NOTES",        // NOTES | FORMULAS
  profileSubTab: "COMPLETED_Q"  // COMPLETED_Q | BOOKMARKED | COMPLETED_PYQ | CONTRIBUTIONS
};

// 1. INITIALIZE SUPABASE SESSION & DATA
async function initSupabaseApp() {
  if (typeof supabaseClient === "undefined") {
    console.error("supabaseClient not loaded. Check supabase-config.js");
    return;
  }

  const { data: { session } } = await supabaseClient.auth.getSession();
  sbState.user = session?.user || null;

  supabaseClient.auth.onAuthStateChange(async (_event, newSession) => {
    sbState.user = newSession?.user || null;
    await loadAllBackendData();
    renderCurrentFourTabView();
  });

  await loadAllBackendData();
  buildFourTabShell();
  navigateFourTab("practice");
}

async function loadAllBackendData() {
  // Fetch public approved submissions (handwritten answers + student notes)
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

  if (sbState.user) {
    // Load student profile
    const { data: prof } = await supabaseClient
      .from("profiles")
      .select("*")
      .eq("id", sbState.user.id)
      .single();
    sbState.profile = prof || null;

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
  } else {
    sbState.profile = null;
    sbState.progressMap = {};
  }
  updateHeaderAuthButton();
}

function updateHeaderAuthButton() {
  const btn = document.getElementById("authBtn");
  if (!btn) return;
  if (sbState.user) {
    const name = sbState.profile?.full_name || sbState.user.email.split("@")[0];
    btn.textContent = `👤 ${name}`;
    btn.onclick = () => navigateFourTab("profile");
  } else {
    btn.textContent = "Student Sign In";
    btn.onclick = () => openSupabaseAuthModal();
  }
}

// 2. BUILD THE 4 MAIN TABS UI SHELL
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

  // Upgrade Auth Modal to Real Supabase Email/Password Login & Signup
  const authModal = document.getElementById("authModal");
  authModal.innerHTML = `
    <div class="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
      <div class="flex items-center justify-between">
        <h3 class="font-extrabold text-base text-slate-900 dark:text-white">MAKAUT Student Account</h3>
        <button onclick="closeAuthModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
      </div>
      <div class="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold">
        <button id="tabLoginMode" onclick="switchAuthTab('LOGIN')" class="py-1.5 rounded-lg bg-white dark:bg-slate-900 text-indigo-600 shadow-sm">Sign In</button>
        <button id="tabSignupMode" onclick="switchAuthTab('SIGNUP')" class="py-1.5 rounded-lg text-slate-600 dark:text-slate-300">Create Account</button>
      </div>
      <form id="sbAuthForm" onsubmit="handleSupabaseAuthSubmit(event)" class="space-y-3">
        <input type="hidden" id="sbAuthMode" value="LOGIN" />
        <div id="signupNameGroup" class="hidden">
          <label class="block text-xs font-semibold mb-1">Full Name</label>
          <input id="sbFullName" type="text" placeholder="e.g., Ananya Sen"
            class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1">Email Address</label>
          <input id="sbEmail" type="email" required placeholder="student@example.com"
            class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs" />
        </div>
        <div>
          <label class="block text-xs font-semibold mb-1">Password (min 6 characters)</label>
          <input id="sbPassword" type="password" required minlength="6" placeholder="••••••••"
            class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs" />
        </div>
        <p id="sbAuthError" class="hidden text-xs text-rose-600 font-semibold"></p>
        <button type="submit" id="sbAuthSubmitBtn" class="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs">
          Sign In
        </button>
      </form>
    </div>
  `;
}

function openSupabaseAuthModal(mode = "LOGIN") {
  switchAuthTab(mode);
  document.getElementById("authModal").classList.remove("hidden");
}

function switchAuthTab(mode) {
  document.getElementById("sbAuthMode").value = mode;
  document.getElementById("sbAuthError").classList.add("hidden");
  const isSignup = mode === "SIGNUP";
  document.getElementById("signupNameGroup").classList.toggle("hidden", !isSignup);
  document.getElementById("sbAuthSubmitBtn").textContent = isSignup ? "Register Student Account" : "Sign In";
  document.getElementById("tabLoginMode").className = !isSignup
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
  const fullName = document.getElementById("sbFullName").value.trim();
  const errEl = document.getElementById("sbAuthError");
  errEl.classList.add("hidden");

  if (mode === "SIGNUP") {
    const { error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName || email.split("@")[0] } }
    });
    if (error) {
      errEl.textContent = error.message;
      errEl.classList.remove("hidden");
      return;
    }
    closeAuthModal();
    showToast("Account created & signed in!");
  } else {
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      errEl.textContent = error.message;
      errEl.classList.remove("hidden");
      return;
    }
    closeAuthModal();
    showToast("Signed in successfully!");
  }
}

async function signOutSupabase() {
  await supabaseClient.auth.signOut();
  showToast("Signed out.");
  navigateFourTab("practice");
}

// 3. NAVIGATION BETWEEN THE 4 MAIN TABS
function navigateFourTab(tab) {
  appState.currentView = tab;
  document.querySelectorAll(".app-view").forEach((el) => el.classList.add("hidden"));

  document.querySelectorAll(".tab4-btn").forEach((btn) => {
    const active = btn.getAttribute("data-tab") === tab;
    btn.className = active
      ? "tab4-btn px-4 py-2 rounded-xl font-bold text-xs sm:text-sm bg-indigo-600 text-white shadow-sm transition"
      : "tab4-btn px-4 py-2 rounded-xl font-semibold text-xs sm:text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition";
  });

  renderCurrentFourTabView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderCurrentFourTabView() {
  const tab = appState.currentView;
  if (tab === "practice") renderPracticeTab();
  if (tab === "pyqs") renderPyqTab();
  if (tab === "profile") renderProfileTab();
  if (tab === "notes") renderNotesTab();
}

// =========================================================================
// TAB 1: PRACTICE QUESTIONS (Module-wise & Topic-wise + Quizzes + Mock Test)
// =========================================================================
function setPracticeSubMode(mode) {
  sbState.practiceSubMode = mode;
  renderPracticeTab();
}

function renderPracticeTab() {
  // Show either bank, quiz, or mock view cleanly under Tab 1
  document.getElementById("view-bank").classList.add("hidden");
  document.getElementById("view-quiz").classList.add("hidden");
  document.getElementById("view-mock").classList.add("hidden");

  // Ensure sub-switcher bar exists at top of Practice tab
  let switcher = document.getElementById("practiceSubSwitcher");
  if (!switcher) {
    switcher = document.createElement("div");
    switcher.id = "practiceSubSwitcher";
    switcher.className = "max-w-7xl mx-auto mb-5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm";
    document.querySelector("main").prepend(switcher);
  }
  switcher.classList.remove("hidden");
  switcher.innerHTML = `
    <div class="flex flex-wrap items-center gap-2">
      <button onclick="setPracticeSubMode('QUESTIONS')" class="px-3.5 py-1.5 rounded-xl text-xs font-bold ${sbState.practiceSubMode === 'QUESTIONS' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}">
        📚 Module & Topic Practice Questions
      </button>
      <button onclick="setPracticeSubMode('QUIZ')" class="px-3.5 py-1.5 rounded-xl text-xs font-bold ${sbState.practiceSubMode === 'QUIZ' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}">
        ⚡ Interactive Quizzes
      </button>
      <button onclick="setPracticeSubMode('MOCK')" class="px-3.5 py-1.5 rounded-xl text-xs font-bold ${sbState.practiceSubMode === 'MOCK' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}">
        📝 70-Mark MAKAUT Mock Test
      </button>
    </div>
    <span class="text-xs text-slate-500">All 120 questions, quizzes & mock tests preserved</span>
  `;

  if (sbState.practiceSubMode === "QUIZ") {
    document.getElementById("view-quiz").classList.remove("hidden");
    return;
  }
  if (sbState.practiceSubMode === "MOCK") {
    document.getElementById("view-mock").classList.remove("hidden");
    return;
  }

  const bankView = document.getElementById("view-bank");
  bankView.classList.remove("hidden");

  // Render category pills focused on Practice Questions (Model, Assignment, Additional Practice, or All)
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
    return `<button onclick="setBankCategory('${c.id}')" class="px-3 py-1.5 rounded-xl text-xs font-semibold ${active ? "bg-indigo-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"}">${c.label}</button>`;
  }).join("");

  const filtered = getFilteredBankQuestions();
  document.getElementById("bankResultCount").textContent = filtered.length;
  document.getElementById("bankCompletedBadge").textContent = appState.completed.size;
  document.getElementById("bankBookmarkBadge").textContent = appState.bookmarks.size;

  const listEl = document.getElementById("bankQuestionList");
  listEl.innerHTML = filtered.map((q) => renderEnhancedQuestionCard(q, "practice")).join("");
  renderKaTeX(listEl);
}

// =========================================================================
// TAB 2: PYQs (Year-wise Previous Year Questions)
// =========================================================================
function renderPyqTab() {
  const switcher = document.getElementById("practiceSubSwitcher");
  if (switcher) switcher.classList.add("hidden");

  const pyqSec = document.getElementById("view-pyqs");
  pyqSec.classList.remove("hidden");

  const pyqPool = EXISTING_QUESTION_BANK.filter((q) => q.source.startsWith("PYQ"));
  const years = ["ALL", "2025-26", "2024-25", "2023-24", "2022-23"];

  const filteredPyqs = pyqPool.filter((q) => {
    if (sbState.pyqYearFilter !== "ALL" && q.year !== sbState.pyqYearFilter) return false;
    if (sbState.pyqModuleFilter !== "ALL" && q.moduleId !== sbState.pyqModuleFilter) return false;
    if (sbState.pyqMarksFilter !== "ALL" && String(q.marks) !== sbState.pyqMarksFilter) return false;
    if (sbState.pyqSearch) {
      const hay = `${q.id} ${q.topic} ${q.questionHtml}`.toLowerCase();
      if (!hay.includes(sbState.pyqSearch)) return false;
    }
    return true;
  });

  pyqSec.innerHTML = `
    <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-lg font-extrabold text-slate-900 dark:text-white">MAKAUT BS-M301 Previous Year Questions (Year-Wise)</h2>
          <p class="text-xs text-slate-500">All 88 official university PYQs (2022–2026) with verified solutions, handwritten answer uploads & discussions.</p>
        </div>
        <span class="px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-xs font-bold">
          Showing ${filteredPyqs.length} of ${pyqPool.length} PYQs
        </span>
      </div>

      <!-- Year Tabs -->
      <div class="flex flex-wrap gap-2">
        ${years.map((yr) => `
          <button onclick="sbState.pyqYearFilter='${yr}'; renderPyqTab();"
            class="px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${sbState.pyqYearFilter === yr ? "bg-indigo-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"}">
            ${yr === "ALL" ? "All Years (88)" : `PYQ ${yr} (22)`}
          </button>
        `).join("")}
      </div>

      <!-- Secondary Filters -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select onchange="sbState.pyqModuleFilter=this.value; renderPyqTab();" class="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium">
          <option value="ALL">All 6 Modules</option>
          ${MODULES.map((m) => `<option value="${m.id}" ${sbState.pyqModuleFilter === m.id ? "selected" : ""}>${m.code}: ${m.title}</option>`).join("")}
        </select>
        <select onchange="sbState.pyqMarksFilter=this.value; renderPyqTab();" class="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium">
          <option value="ALL">All Marks (1M, 5M, 15M)</option>
          <option value="1" ${sbState.pyqMarksFilter === "1" ? "selected" : ""}>Group A — 1 Mark</option>
          <option value="5" ${sbState.pyqMarksFilter === "5" ? "selected" : ""}>Group B — 5 Marks</option>
          <option value="15" ${sbState.pyqMarksFilter === "15" ? "selected" : ""}>Group C — 15 Marks</option>
        </select>
        <input type="text" value="${sbState.pyqSearch}" oninput="sbState.pyqSearch=this.value.toLowerCase(); renderPyqTab();"
          placeholder="Search PYQs..." class="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs" />
      </div>
    </div>

    <div id="pyqCardsContainer" class="space-y-4">
      ${filteredPyqs.map((q) => renderEnhancedQuestionCard(q, "pyq")).join("")}
    </div>
  `;
  renderKaTeX(pyqSec);
}

// =========================================================================
// SHARED QUESTION CARD WITH CLOUD BOOKMARK, COMPLETE, ANSWER UPLOAD & COMMENTS
// =========================================================================
function renderEnhancedQuestionCard(q, itemType) {
  const modObj = MODULES.find((m) => m.id === q.moduleId);
  const sol = SOLUTIONS_MAP[q.id] || { status: "Verified", finalAnswer: "", stepsHtml: "" };
  const isSolOpen = appState.openSolutions.has(q.id);
  const isBookmarked = appState.bookmarks.has(q.id);
  const isCompleted = appState.completed.has(q.id);

  // Filter approved handwritten answers & comments for this specific question
  const qSubmissions = sbState.submissions.filter((s) => s.item_id === q.id);
  const qComments = sbState.comments.filter((c) => c.item_id === q.id);

  return `
    <article class="bg-white dark:bg-slate-900 rounded-2xl border ${isCompleted ? "border-emerald-400 dark:border-emerald-700" : "border-slate-200 dark:border-slate-800"} p-5 shadow-sm space-y-4">
      <!-- Top Metadata & Progress Buttons -->
      <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">${q.id}</span>
          <span class="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-900 text-white">${q.source}</span>
          <span class="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">${q.marks}M • ${q.difficulty}</span>
          <span class="text-xs font-medium px-2.5 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300">${modObj ? modObj.code : q.moduleId}: ${q.topic}</span>
        </div>

        <div class="flex items-center gap-2">
          <button onclick="toggleCloudProgress('${itemType}', '${q.id}', 'is_bookmarked')"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold border ${isBookmarked ? "bg-amber-100 text-amber-900 border-amber-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"}">
            ${isBookmarked ? "★ Bookmarked" : "☆ Bookmark"}
          </button>
          <button onclick="toggleCloudProgress('${itemType}', '${q.id}', 'is_completed')"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold border ${isCompleted ? "bg-emerald-600 text-white border-emerald-600" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"}">
            ${isCompleted ? "✓ Completed" : "Mark Completed"}
          </button>
        </div>
      </div>

      <!-- Question Body -->
      <div class="text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-relaxed">
        ${q.questionHtml}
      </div>

      <!-- Solution Toggle -->
      <div>
        <button onclick="appState.openSolutions.has('${q.id}') ? appState.openSolutions.delete('${q.id}') : appState.openSolutions.add('${q.id}'); renderCurrentFourTabView();"
          class="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm">
          ${isSolOpen ? "▲ Hide Verified Solution" : "▼ Show Verified Solution"}
        </button>
      </div>

      <!-- Verified Solution Drawer -->
      <div class="${isSolOpen ? "block" : "hidden"} rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-2.5 text-xs sm:text-sm">
        <div class="font-bold text-emerald-700 dark:text-emerald-400">Final Answer: <span class="text-slate-900 dark:text-white">${sol.finalAnswer}</span></div>
        <div class="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-xs"><strong>Formula:</strong> ${sol.formulaUsed}</div>
        <div class="space-y-2">${sol.stepsHtml}</div>
      </div>

      <!-- HANDWRITTEN ANSWERS & STUDENT COMMENTS SECTION -->
      <div class="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <!-- Handwritten Answer Uploads -->
        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="font-bold text-slate-800 dark:text-slate-200">📝 Student Handwritten Answers (${qSubmissions.length})</span>
          </div>
          ${qSubmissions.length === 0
            ? `<p class="text-slate-400">No handwritten solutions uploaded yet.</p>`
            : `<div class="space-y-2 max-h-40 overflow-y-auto">
                ${qSubmissions.map((sub) => `
                  <div class="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                    <div>
                      <a href="${sub.file_url}" target="_blank" class="font-bold text-indigo-600 hover:underline">📎 ${sub.title || "Handwritten Solution"}</a>
                      <div class="text-[11px] text-slate-400">by ${sub.profiles?.full_name || "Student"}</div>
                    </div>
                    ${sbState.user && sbState.user.id === sub.user_id
                      ? `<button onclick="deleteSubmission('${sub.id}', '${sub.file_path}')" class="text-rose-600 font-semibold hover:underline">Delete</button>`
                      : ""}
                  </div>
                `).join("")}
              </div>`
          }
          <form onsubmit="handleFileSubmission(event, '${itemType}', '${q.id}')" class="flex flex-col sm:flex-row gap-2 pt-1">
            <input type="file" name="uploadFile" accept="image/jpeg,image/png,image/webp,application/pdf" required
              class="text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold" />
            <button type="submit" class="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white font-semibold shrink-0">
              Upload Answer
            </button>
          </form>
        </div>

        <!-- Comments / Discussion -->
        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
          <span class="font-bold text-slate-800 dark:text-slate-200 block">💬 Student Discussion (${qComments.length})</span>
          <div class="space-y-1.5 max-h-40 overflow-y-auto">
            ${qComments.length === 0
              ? `<p class="text-slate-400">No comments yet. Ask a doubt or share a tip!</p>`
              : qComments.map((c) => `
                <div class="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-2">
                  <div>
                    <span class="font-bold text-indigo-600">${c.profiles?.full_name || "Student"}:</span>
                    <span class="text-slate-700 dark:text-slate-300">${c.content}</span>
                  </div>
                  ${sbState.user && sbState.user.id === c.user_id
                    ? `<button onclick="deleteComment('${c.id}')" class="text-rose-500 text-[11px] shrink-0">✕</button>`
                    : ""}
                </div>
              `).join("")}
          </div>
          <form onsubmit="handlePostComment(event, '${itemType}', '${q.id}')" class="flex gap-2 pt-1">
            <input type="text" name="commentText" required placeholder="Write a comment..."
              class="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs" />
            <button type="submit" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">Post</button>
          </form>
        </div>
      </div>
    </article>
  `;
}

// =========================================================================
// TAB 3: YOUR PROFILE (Personal Details, Completed, Bookmarks, Contributions)
// =========================================================================
function renderProfileTab() {
  const switcher = document.getElementById("practiceSubSwitcher");
  if (switcher) switcher.classList.add("hidden");

  const profSec = document.getElementById("view-profile");
  profSec.classList.remove("hidden");

  if (!sbState.user) {
    profSec.innerHTML = `
      <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-lg mx-auto space-y-4 shadow-sm">
        <div class="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center text-2xl mx-auto font-bold">👤</div>
        <h2 class="text-lg font-extrabold text-slate-900 dark:text-white">Sign In to Your Student Profile</h2>
        <p class="text-xs text-slate-500 leading-relaxed">
          Create a free account or sign in to save bookmarks, track completed practice questions & PYQs, upload handwritten answers/notes, and participate in discussions.
        </p>
        <div class="flex justify-center gap-3 pt-2">
          <button onclick="openSupabaseAuthModal('LOGIN')" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">Sign In</button>
          <button onclick="openSupabaseAuthModal('SIGNUP')" class="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold">Create Account</button>
        </div>
      </div>
    `;
    return;
  }

  const practiceCompleted = ALL_QUESTIONS.filter((q) => !q.source.startsWith("PYQ") && appState.completed.has(q.id));
  const pyqCompleted = EXISTING_QUESTION_BANK.filter((q) => q.source.startsWith("PYQ") && appState.completed.has(q.id));
  const bookmarkedItems = ALL_QUESTIONS.filter((q) => appState.bookmarks.has(q.id));
  const mySubmissions = sbState.submissions.filter((s) => s.user_id === sbState.user.id);

  profSec.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <!-- Personal Details Card -->
      <div class="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4 h-fit">
        <div class="flex items-center justify-between">
          <h2 class="text-base font-extrabold text-slate-900 dark:text-white">Personal Details</h2>
          <button onclick="signOutSupabase()" class="text-xs text-rose-600 font-semibold hover:underline">Sign Out</button>
        </div>
        <form onsubmit="updateStudentProfile(event)" class="space-y-3 text-xs">
          <div>
            <label class="block font-semibold mb-1">Email</label>
            <input type="text" disabled value="${sbState.user.email}" class="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/50 px-3 py-2 text-slate-500" />
          </div>
          <div>
            <label class="block font-semibold mb-1">Full Name</label>
            <input id="profFullName" type="text" required value="${sbState.profile?.full_name || ""}"
              class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2" />
          </div>
          <div>
            <label class="block font-semibold mb-1">MAKAUT College Name</label>
            <input id="profCollege" type="text" value="${sbState.profile?.college_name || ""}" placeholder="e.g., Heritage Institute of Technology"
              class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2" />
          </div>
          <div>
            <label class="block font-semibold mb-1">Department / Semester</label>
            <input id="profDept" type="text" value="${sbState.profile?.department || "B.Tech 3rd Sem"}"
              class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2" />
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
            Save Profile Details
          </button>
        </form>
      </div>

      <!-- Progress & Contributions Tabs -->
      <div class="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <div class="flex flex-wrap gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <button onclick="sbState.profileSubTab='COMPLETED_Q'; renderProfileTab();" class="px-3 py-1.5 rounded-xl text-xs font-bold ${sbState.profileSubTab === 'COMPLETED_Q' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">
            Completed Questions (${practiceCompleted.length})
          </button>
          <button onclick="sbState.profileSubTab='BOOKMARKED'; renderProfileTab();" class="px-3 py-1.5 rounded-xl text-xs font-bold ${sbState.profileSubTab === 'BOOKMARKED' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">
            Bookmarked (${bookmarkedItems.length})
          </button>
          <button onclick="sbState.profileSubTab='COMPLETED_PYQ'; renderProfileTab();" class="px-3 py-1.5 rounded-xl text-xs font-bold ${sbState.profileSubTab === 'COMPLETED_PYQ' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">
            Completed PYQs (${pyqCompleted.length})
          </button>
          <button onclick="sbState.profileSubTab='CONTRIBUTIONS'; renderProfileTab();" class="px-3 py-1.5 rounded-xl text-xs font-bold ${sbState.profileSubTab === 'CONTRIBUTIONS' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">
            My Contributions (${mySubmissions.length})
          </button>
        </div>

        <div id="profileSubContent" class="space-y-2.5 text-xs">
          ${renderProfileSubContent(practiceCompleted, bookmarkedItems, pyqCompleted, mySubmissions)}
        </div>
      </div>
    </div>
  `;
}

function renderProfileSubContent(practiceCompleted, bookmarkedItems, pyqCompleted, mySubmissions) {
  if (sbState.profileSubTab === "CONTRIBUTIONS") {
    if (mySubmissions.length === 0) return `<p class="text-slate-500 py-6 text-center">You haven't uploaded any handwritten answers or notes yet.</p>`;
    return mySubmissions.map((sub) => `
      <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div>
          <span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold uppercase mr-1">${sub.item_type}</span>
          <a href="${sub.file_url}" target="_blank" class="font-bold text-slate-900 dark:text-white hover:underline">${sub.title || sub.item_id}</a>
          <span class="text-slate-400 ml-2">(${sub.item_id})</span>
        </div>
        <button onclick="deleteSubmission('${sub.id}', '${sub.file_path}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 font-semibold">Delete</button>
      </div>
    `).join("");
  }

  const list = sbState.profileSubTab === "COMPLETED_Q"
    ? practiceCompleted
    : sbState.profileSubTab === "BOOKMARKED"
      ? bookmarkedItems
      : pyqCompleted;

  if (list.length === 0) return `<p class="text-slate-500 py-6 text-center">No items recorded in this list yet.</p>`;
  return list.map((q) => `
    <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
      <div>
        <span class="font-mono font-bold text-indigo-600 mr-1.5">[${q.id}]</span>
        <span class="font-semibold">${q.topic}</span>
        <span class="text-slate-400 ml-1">(${q.source} • ${q.marks}M)</span>
      </div>
      <button onclick="appState.openSolutions.add('${q.id}'); navigateFourTab('${q.source.startsWith('PYQ') ? 'pyqs' : 'practice'}');"
        class="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold">Open</button>
    </div>
  `).join("");
}

// =========================================================================
// TAB 4: NOTES (Topic-wise Notes + Formula Book + Student Note Uploads & Comments)
// =========================================================================
function renderNotesTab() {
  const switcher = document.getElementById("practiceSubSwitcher");
  if (switcher) switcher.classList.add("hidden");

  document.getElementById("view-notes").classList.add("hidden");
  document.getElementById("view-formulas").classList.add("hidden");

  let noteBar = document.getElementById("notesSubSwitcher");
  if (!noteBar) {
    noteBar = document.createElement("div");
    noteBar.id = "notesSubSwitcher";
    noteBar.className = "max-w-7xl mx-auto mb-5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm";
    document.querySelector("main").prepend(noteBar);
  }
  noteBar.classList.remove("hidden");
  noteBar.innerHTML = `
    <div class="flex gap-2">
      <button onclick="sbState.notesSubMode='NOTES'; renderNotesTab();" class="px-3.5 py-1.5 rounded-xl text-xs font-bold ${sbState.notesSubMode === 'NOTES' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">
        📖 Topic-Wise Study Notes (50 Topics)
      </button>
      <button onclick="sbState.notesSubMode='FORMULAS'; renderNotesTab();" class="px-3.5 py-1.5 rounded-xl text-xs font-bold ${sbState.notesSubMode === 'FORMULAS' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}">
        ∑ Complete Formula Book
      </button>
    </div>
  `;

  if (sbState.notesSubMode === "FORMULAS") {
    document.getElementById("view-formulas").classList.remove("hidden");
    renderFormulaBook();
    return;
  }

  document.getElementById("view-notes").classList.remove("hidden");
  renderTopicNotesView();

  // Append Student-Contributed Notes Upload & Topic Comments below the note
  const topicKey = `${appState.activeNoteModule}:${appState.activeNoteTopic}`;
  const noteSubs = sbState.submissions.filter((s) => s.item_type === "note" && s.item_id === topicKey);
  const noteComms = sbState.comments.filter((c) => c.item_type === "note" && c.item_id === topicKey);

  const article = document.getElementById("topicNoteContent");
  const extraBox = document.createElement("div");
  extraBox.className = "pt-5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs";
  extraBox.innerHTML = `
    <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
      <h4 class="font-bold text-slate-900 dark:text-white">📄 Student-Contributed Notes & PDFs (${noteSubs.length})</h4>
      ${noteSubs.length === 0
        ? `<p class="text-slate-400">No student notes uploaded for this topic yet.</p>`
        : noteSubs.map((s) => `
          <div class="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <a href="${s.file_url}" target="_blank" class="font-bold text-indigo-600 hover:underline">📎 ${s.title || "Student Note PDF"}</a>
            <span class="text-[11px] text-slate-400">by ${s.profiles?.full_name || "Student"}</span>
          </div>
        `).join("")}
      <form onsubmit="handleFileSubmission(event, 'note', '${topicKey.replace(/'/g, "\\'")}')" class="space-y-2 pt-1">
        <input type="text" name="noteTitle" required placeholder="Note title (e.g., Handwritten Formula Summary)"
          class="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs" />
        <div class="flex gap-2">
          <input type="file" name="uploadFile" accept="application/pdf,image/jpeg,image/png" required class="text-[11px] flex-1" />
          <button type="submit" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">Upload Note</button>
        </div>
      </form>
    </div>

    <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
      <h4 class="font-bold text-slate-900 dark:text-white">💬 Topic Discussion (${noteComms.length})</h4>
      <div class="space-y-1.5 max-h-40 overflow-y-auto">
        ${noteComms.length === 0
          ? `<p class="text-slate-400">No comments on this topic yet.</p>`
          : noteComms.map((c) => `
            <div class="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <span class="font-bold text-indigo-600">${c.profiles?.full_name || "Student"}:</span> ${c.content}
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
// SUPABASE CRUD ACTIONS (PROGRESS, PROFILE, FILE UPLOADS, COMMENTS)
// =========================================================================
async function toggleCloudProgress(itemType, itemId, field) {
  if (!sbState.user) {
    openSupabaseAuthModal("LOGIN");
    showToast("Please sign in to save bookmarks and completed progress.");
    return;
  }

  const key = `${itemType}_${itemId}`;
  const existing = sbState.progressMap[key] || {
    user_id: sbState.user.id,
    item_type: itemType,
    item_id: itemId,
    is_bookmarked: false,
    is_completed: false
  };

  const updated = { ...existing, [field]: !existing[field], updated_at: new Date().toISOString() };
  const { error } = await supabaseClient
    .from("user_progress")
    .upsert(updated, { onConflict: "user_id,item_type,item_id" });

  if (error) {
    showToast("Error saving progress: " + error.message);
    return;
  }

  await loadAllBackendData();
  renderCurrentFourTabView();
  showToast(updated[field] ? "Saved to your profile!" : "Removed from your profile.");
}

async function updateStudentProfile(e) {
  e.preventDefault();
  if (!sbState.user) return;
  const full_name = document.getElementById("profFullName").value.trim();
  const college_name = document.getElementById("profCollege").value.trim();
  const department = document.getElementById("profDept").value.trim();

  const { error } = await supabaseClient
    .from("profiles")
    .update({ full_name, college_name, department })
    .eq("id", sbState.user.id);

  if (error) {
    showToast("Update failed: " + error.message);
    return;
  }
  await loadAllBackendData();
  renderProfileTab();
  showToast("Profile updated!");
}

async function handleFileSubmission(e, itemType, itemId) {
  e.preventDefault();
  if (!sbState.user) {
    openSupabaseAuthModal("LOGIN");
    showToast("Please sign in before uploading files.");
    return;
  }

  const form = e.target;
  const file = form.querySelector('input[name="uploadFile"]').files[0];
  const titleInput = form.querySelector('input[name="noteTitle"]');
  if (!file) return;

  if (file.size > 10 * 1024 * 1024) {
    showToast("File must be under 10 MB.");
    return;
  }

  showToast("Uploading file...");
  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = `${sbState.user.id}/${Date.now()}_${cleanName}`;

  const { error: uploadError } = await supabaseClient.storage
    .from("student-uploads")
    .upload(filePath, file);

  if (uploadError) {
    showToast("Upload failed: " + uploadError.message);
    return;
  }

  const { data: pubData } = supabaseClient.storage
    .from("student-uploads")
    .getPublicUrl(filePath);

  const { error: dbError } = await supabaseClient.from("submissions").insert({
    user_id: sbState.user.id,
    item_type: itemType,
    item_id: itemId,
    title: titleInput ? titleInput.value.trim() : file.name,
    file_url: pubData.publicUrl,
    file_path: filePath,
    file_type: file.type,
    is_approved: true
  });

  if (dbError) {
    showToast("Database error: " + dbError.message);
    return;
  }

  form.reset();
  await loadAllBackendData();
  renderCurrentFourTabView();
  showToast("Uploaded successfully!");
}

async function deleteSubmission(subId, filePath) {
  if (!sbState.user) return;
  await supabaseClient.storage.from("student-uploads").remove([filePath]);
  await supabaseClient.from("submissions").delete().eq("id", subId);
  await loadAllBackendData();
  renderCurrentFourTabView();
  showToast("Submission deleted.");
}

async function handlePostComment(e, itemType, itemId) {
  e.preventDefault();
  if (!sbState.user) {
    openSupabaseAuthModal("LOGIN");
    showToast("Please sign in before posting a comment.");
    return;
  }

  const form = e.target;
  const input = form.querySelector('input[name="commentText"]');
  const content = input.value.trim();
  if (!content) return;

  const { error } = await supabaseClient.from("comments").insert({
    user_id: sbState.user.id,
    item_type: itemType,
    item_id: itemId,
    content
  });

  if (error) {
    showToast("Comment failed: " + error.message);
    return;
  }

  input.value = "";
  await loadAllBackendData();
  renderCurrentFourTabView();
  showToast("Comment posted!");
}

async function deleteComment(commentId) {
  if (!sbState.user) return;
  await supabaseClient.from("comments").delete().eq("id", commentId);
  await loadAllBackendData();
  renderCurrentFourTabView();
  showToast("Comment deleted.");
}

// Hide notesSubSwitcher when leaving Notes tab
const _origNavFour = navigateFourTab;
navigateFourTab = function(tab) {
  const noteBar = document.getElementById("notesSubSwitcher");
  if (noteBar && tab !== "notes") noteBar.classList.add("hidden");
  _origNavFour(tab);
};

window.addEventListener("load", () => {
  initSupabaseApp();
});
