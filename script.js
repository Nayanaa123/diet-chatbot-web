/* DietBot Advanced - runs entirely in the browser
   Features: fuzzy match, recipes (ingredients + steps + calories),
   simple meal planner, persistent localStorage user & custom recipes.
*/

// ---------- Utilities ----------
function nowTime() {
  const d = new Date();
  return d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
}

// simple Levenshtein distance for fuzzy matching
function levenshtein(a, b) {
  if (!a) return b.length;
  if (!b) return a.length;
  a = a.toLowerCase(); b = b.toLowerCase();
  const m = [], n = a.length, o = b.length;
  for (let i = 0; i <= n; i++) { m[i] = [i]; }
  for (let j = 1; j <= o; j++) m[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= o; j++) {
      const cost = a[i-1] === b[j-1] ? 0 : 1;
      m[i][j] = Math.min(m[i-1][j]+1, m[i][j-1]+1, m[i-1][j-1]+cost);
    }
  }
  return m[n][o];
}

// similarity: normalized 0..1
function similarity(a,b){ const d = levenshtein(a,b); const maxLen = Math.max(a.length,b.length); return 1 - (d/maxLen); }

// ---------- Data: recipes and tips ----------
const defaultRecipes = [
  { id: 'r1', name: 'Oatmeal with Banana & Almonds', calories: 350,
    ingredients: ['1/2 cup rolled oats', '1 cup milk/water', '1 banana', '10 almonds', '1 tsp honey'],
    steps: ['Cook oats in milk or water for 5 minutes', 'Slice banana and add on top', 'Sprinkle almonds and honey'] },
  { id: 'r2', name: 'Grilled Chicken + Quinoa Salad', calories: 520,
    ingredients: ['150g chicken breast', '1/2 cup quinoa', 'mixed salad greens', 'olive oil', 'lemon'],
    steps: ['Cook quinoa according to package', 'Grill chicken and slice', 'Mix with greens, dress with oil+lemon'] },
  { id: 'r3', name: 'Lentil Soup', calories: 300,
    ingredients: ['1 cup lentils', '1 carrot', '1 onion', 'garlic', 'vegetable stock'],
    steps: ['Sauté onion and garlic', 'Add chopped carrot, lentils, and stock', 'Simmer until lentils are soft'] },
  { id: 'r4', name: 'Peanut Butter Banana Smoothie', calories: 450,
    ingredients: ['1 banana','2 tbsp peanut butter','1 cup milk','1/4 cup oats'],
    steps: ['Blend all ingredients until smooth'] },
  { id: 'r5', name: 'Roasted Chickpeas', calories: 180,
    ingredients: ['1 can chickpeas','1 tbsp olive oil','spices'],
    steps: ['Toss chickpeas with oil and spices','Roast at 200°C for 20-30 mins'] }
];

// diet tips simple mapping
const tips = {
  breakfast: 'A balanced breakfast includes protein + complex carbs + fruit. Try oats, eggs, or a smoothie.',
  lunch: 'Include lean protein, whole grains, and lots of vegetables.',
  dinner: 'Keep dinner lighter—protein + veggies. Avoid large portions of refined carbs late.',
  hydration: 'Drink water regularly. Aim 2-3 L/day depending on activity.',
  protein: 'Protein sources: eggs, chicken, fish, legumes, tofu, dairy.',
  fiber: 'Eat whole grains, fruits, veggies and legumes for fiber.'
};

// ---------- Persistent storage (localStorage) ----------
const STORAGE_KEY = 'dietbot_v1';
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { recipes: defaultRecipes.slice(), profile: {} };
    const parsed = JSON.parse(raw);
    if (!parsed.recipes) parsed.recipes = defaultRecipes.slice();
    return parsed;
  } catch (e) { return { recipes: defaultRecipes.slice(), profile: {} }; }
}
function saveState(state) { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

let state = loadState();

// ---------- UI helpers ----------
const chatWindow = document.getElementById('chatWindow');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const suggestBtn = document.getElementById('suggestBtn');
const suggestionsBox = document.getElementById('suggestions');

function appendMessage(text, who='bot') {
  const div = document.createElement('div');
  div.className = 'message ' + (who === 'bot' ? 'bot' : 'user');
  div.innerHTML = `<div>${text}</div><div class="meta">${nowTime()}</div>`;
  chatWindow.appendChild(div);
  chatWindow.scrollTop = chatWindow.scrollHeight;
}

// typing indicator
function botTyping(times=800) {
  const t = document.createElement('div');
  t.className='message bot';
  t.innerHTML = '<div>DietBot: <em>typing...</em></div>';
  chatWindow.appendChild(t);
  chatWindow.scrollTop = chatWindow.scrollHeight;
  return t;
}

// ---------- Intent matching ----------
function findBestKey(query, choices) {
  // returns best choice key and score
  let best = null, bestScore = 0;
  for (const key of Object.keys(choices)) {
    const sim = similarity(query, key);
    if (sim > bestScore) { bestScore = sim; best = key; }
  }
  return { key: best, score: bestScore };
}

// find best recipe by name or by keywords
function findSimilarRecipe(query) {
  query = query.toLowerCase();
  let best = null, bestScore = 0;
  for (const r of state.recipes) {
    let sim = similarity(query, r.name.toLowerCase());
    // also check ingredients
    for (const ing of r.ingredients) {
      sim = Math.max(sim, similarity(query, ing.toLowerCase()));
    }
    if (sim > bestScore) { bestScore = sim; best = r; }
  }
  return { recipe: best, score: bestScore };
}

// ---------- Core response logic ----------
function handleQuery(raw) {
  const q = raw.trim().toLowerCase();
  if (!q) { appendMessage("Please type a question 😊"); return; }

  appendMessage(`You: ${raw}`, 'user');

  // quick commands
  if (q === 'help' || q === 'options' || q==='menu') {
    appendMessage("Try: 'breakfast', 'recipe <name>', 'plan <calories>', 'add recipe', 'my profile', 'suggestions'");
    return;
  }
  if (q.startsWith('recipe ')) {
    const target = q.slice(7).trim();
    const {recipe, score} = findSimilarRecipe(target);
    if (recipe && score > 0.35) {
      showRecipe(recipe);
    } else {
      appendMessage("I couldn't find that recipe. Try a similar name or check Suggestions.");
    }
    return;
  }
  if (q.startsWith('plan ')) {
    const parts = q.split(' ');
    const cal = parseInt(parts[1]);
    if (isNaN(cal)) { appendMessage("Please provide a number: plan 1800"); return; }
    const plan = makeMealPlan(cal);
    appendMessage(plan);
    return;
  }
  if (q === 'my profile') {
    appendMessage(`Profile: ${JSON.stringify(state.profile || {})}`);
    return;
  }

  // direct tip matching
  const tipMatch = findBestKey(q, tips);
  if (tipMatch.score > 0.45) {
    appendMessage(tips[tipMatch.key]); return;
  }

  // recipe lookup by ingredients or name
  const recMatch = findSimilarRecipe(q);
  if (recMatch.score > 0.42) { showRecipe(recMatch.recipe); return; }

  // calorie lookup: if query contains 'calorie' or 'kcal'
  if (q.includes('calorie') || q.includes('cal') || q.match(/\d+\s*k?cal/)) {
    // try to detect number
    const m = q.match(/(\d+)\s*k?cal/);
    if (m) {
      appendMessage(`You asked about ${m[0]}. If you want a meal plan, type: plan ${m[1]}`);
    } else {
      appendMessage("Ask like 'how many calories in oatmeal' or 'plan 1800' to create a meal plan.");
    }
    return;
  }

  // fallback: show close suggestions
  appendMessage("Sorry — I didn't fully understand. Here are suggestions:");
  showSuggestions();
}

// ---------- Show recipe nicely ----------
function showRecipe(r) {
  const lines = [];
  lines.push(`<strong>${r.name}</strong> — ${r.calories} kcal`);
  lines.push('<em>Ingredients:</em>');
  r.ingredients.forEach(i => lines.push('- ' + i));
  lines.push('<em>Steps:</em>');
  r.steps.forEach((s, idx) => lines.push((idx+1) + '. ' + s));
  appendMessage(lines.join('<br>'));
}

// ---------- Meal planner (very simple) ----------
function makeMealPlan(targetCal) {
  // pick breakfast (~25%), lunch (~35%), dinner (~30%), snack (~10%)
  const distribution = { breakfast: 0.25, lunch: 0.35, dinner: 0.30, snack: 0.10 };
  const chosen = {};
  const recs = state.recipes.slice();
  // simple greedy: find recipe whose calories best match each bucket
  for (const key of Object.keys(distribution)) {
    const bucket = Math.round(targetCal * distribution[key]);
    let best = null, bestDiff = Infinity;
    for (const r of recs) {
      const diff = Math.abs(r.calories - bucket);
      if (diff < bestDiff) { bestDiff = diff; best = r; }
    }
    chosen[key] = best;
  }
  let out = `<strong>Meal plan for ~${targetCal} kcal/day</strong><br>`;
  for (const k of ['breakfast','lunch','dinner','snack']) {
    const r = chosen[k];
    out += `<br><strong>${k.toUpperCase()}</strong>: ${r ? r.name + ' ('+r.calories+' kcal)' : '—'}`;
  }
  return out;
}

// ---------- Suggestions UI ----------
function showSuggestions() {
  suggestionsBox.innerHTML = '';
  const suggs = [
    'breakfast','lunch','dinner','snack','pre workout','post workout',
    'recipe oatmeal','recipe chicken','plan 1800','my profile','help'
  ];
  suggs.forEach(s => {
    const b = document.createElement('div'); b.className='sugg'; b.textContent = s;
    b.onclick = () => { userInput.value = s; userInput.focus(); };
    suggestionsBox.appendChild(b);
  });
  suggestionsBox.classList.remove('hidden');
}

// ---------- Profile saving ----------
const nameInput = document.getElementById('userName');
const calInput = document.getElementById('calGoal');
document.getElementById('saveProfile').addEventListener('click', () => {
  state.profile = { name: nameInput.value.trim(), calGoal: parseInt(calInput.value) || null };
  saveState(state);
  appendMessage('Profile saved: ' + JSON.stringify(state.profile));
});

// ---------- Add custom recipe ----------
document.getElementById('addRecipeBtn').addEventListener('click', () => {
  const name = document.getElementById('newRecipeName').value.trim();
  const ingredients = document.getElementById('newRecipeIngredients').value.trim().split('\n').map(s=>s.trim()).filter(Boolean);
  const steps = document.getElementById('newRecipeSteps').value.trim().split('\n').map(s=>s.trim()).filter(Boolean);
  const calories = parseInt(document.getElementById('newRecipeCalories').value) || 0;
  if (!name || ingredients.length===0 || steps.length===0) {
    appendMessage('Please provide name, ingredients, and steps for the recipe.');
    return;
  }
  const id = 'r' + (Date.now());
  const rec = { id, name, ingredients, steps, calories };
  state.recipes.push(rec);
  saveState(state);
  appendMessage(`Recipe "${name}" added locally. Use "recipe ${name}" to view.`);
});

// ---------- Wire up send button & input ----------
sendBtn.addEventListener('click', ()=> { handleQuery(userInput.value); userInput.value=''; suggestionsBox.classList.add('hidden'); });
userInput.addEventListener('keydown', (e)=> { if (e.key === 'Enter') { sendBtn.click(); }});
suggestBtn.addEventListener('click', ()=> { showSuggestions(); });

// show some initial welcome messages
appendMessage('DietBot: Hi! I can give diet tips, recipes, and create a simple meal plan. Type "help" for quick commands.');
appendMessage('Tips: try "recipe oatmeal", "plan 1800", "breakfast", or click Suggestions.');

// populate profile fields from state
if (state.profile) {
  if (state.profile.name) nameInput.value = state.profile.name;
  if (state.profile.calGoal) calInput.value = state.profile.calGoal;
}