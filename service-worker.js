const CACHE_NAME = "keizai-quiz-v108";
const ASSETS = [
  "./",
  "./index.html",
  "./study-quiz-site.html",
  "./quiz-question.css",
  "./battle/",
  "./battle/index.html",
  "./battle/style.css",
  "./battle/client.js",
  "./textbooks/database.html",
  "./textbooks/data-mining.html",
  "./textbooks/book.css",
  "./textbooks/reader.js",
  "./textbooks/chapter-practice.js",
  "./styles.css",
  "./app.js",
  "./questions.js",
  "./predicted_questions.js",
  "./study_extra_questions.js",
  "./database_questions.js",
  "./database_prediction_questions.js",
  "./database_final_questions.js",
  "./database_quiz4_questions.js",
  "./assets/database-quiz3-figure1.png",
  "./assets/database-quiz3-figure2.png",
  "./assets/ref-db-pred-er.png",
  "./data_mining_questions.js",
  "./data_mining_quiz3_questions.js",
  "./data_mining_quiz4_questions.js",
  "./data_mining_prediction_questions.js",
  "./data_mining_final_questions.js",
  "./assets/ref-dm-final-decision-tree.png",
  "./data_mining_compact_questions.js",
  "./final_practical_questions.js",
  "./physics_questions.js",
  "./physics_quiz3_questions.js",
  "./physics_quiz4_questions.js",
  "./physics_guides.js",
  "./assets/ref-dm-pred-dendrogram.png",
  "./assets/ref-dm-pred-mosaic.png",
  "./assets/ref-dm-exercise2-ppm.png",
  "./assets/ref-dm-exercise4-scatter.png",
  "./assets/database-quiz1-table1.png",
  "./assets/database-quiz1-table2.png",
  "./assets/database-quiz1-table3.png",
  "./assets/database-quiz1-table4.png",
  "./human_centered_final_guide.js",
  "./economics_final_guide.js",
  "./audio_engineering_guides.js",
  "./second_semester_guides.js",
  "./manifest.webmanifest",
  "./icon.svg",
  "./examples/question-template.csv",
  "./assets/keizai-2-figure-1.png",
  "./assets/keizai-3-figure-1.jpg",
  "./assets/ref-audio-larynx-test-redacted.png",
  "./assets/ref-audio-final-08-resonance.png",
  "./assets/ref-audio-final-09-two-mass.png",
  "./assets/ref-audio-final-10-rosenberg.png",
  "./assets/ref-audio-spectrum-cepstrum.svg",
  "./assets/ref-audio-vocal-tract.svg",
  "./assets/ref-audio-vowel-pentagon.svg",
  "./assets/ref-knowledge-decision-tree.svg",
  "./assets/ref-knowledge-electricity-tree.svg",
  "./assets/ref-knowledge-neural.svg",
  "./assets/ref-knowledge-final-r-matrices.png",
  "./assets/ref-knowledge-quiz-expert-system.png",
  "./assets/ref-knowledge-quiz-tree.png",
  "./assets/ref-knowledge-quiz4-perceptron1.png",
  "./assets/ref-knowledge-quiz5-perceptron.png",
  "./assets/ref-knowledge-quiz5-multilayer-perceptron.png",
  "./assets/ref-ml-gradient-hessian.svg",
  "./assets/ref-ml-normal-distribution.svg",
  "./assets/ref-regression.svg",
  "./assets/acoustics-final-cheatsheet-concepts.svg",
  "./assets/acoustics-final-cheatsheet-calculations.svg",
  "./assets/acoustics-final-cheatsheet-concepts.png",
  "./assets/acoustics-final-cheatsheet-calculations.png",
  "./assets/acoustics-final-cheatsheet-concepts.pdf",
  "./assets/acoustics-final-cheatsheet-calculations.pdf"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  // Leave PDFs to the browser so its viewer can use native byte-range requests.
  if (/\/textbooks\/[^/]+\.pdf$/.test(new URL(event.request.url).pathname)) return;

  const shouldRefresh =
    event.request.mode === "navigate" ||
    ["document", "script", "style", "worker"].includes(event.request.destination);

  event.respondWith(
    (shouldRefresh
      ? fetch(event.request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      }).catch(() => caches.match(event.request).then((cached) => cached || caches.match("./index.html")))
      : caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return response;
        }).catch(() => caches.match("./index.html"));
      }))
  );
});
