document.querySelectorAll("figure > svg.diagram").forEach((diagram, index) => {
  const frame = document.createElement("div");
  frame.className = "diagram-frame";
  frame.id = `diagram-${index + 1}`;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "diagram-toggle";
  toggle.textContent = "図を拡大";
  toggle.setAttribute("aria-controls", frame.id);
  toggle.setAttribute("aria-expanded", "false");
  diagram.before(toggle, frame);
  frame.append(diagram);

  toggle.addEventListener("click", () => {
    const zoomed = frame.classList.toggle("is-zoomed");
    toggle.textContent = zoomed ? "図を縮小" : "図を拡大";
    toggle.setAttribute("aria-expanded", String(zoomed));
    if (zoomed) {
      frame.tabIndex = 0;
      frame.setAttribute("role", "region");
      frame.setAttribute("aria-label", "拡大図");
    } else {
      frame.scrollLeft = 0;
      frame.removeAttribute("tabindex");
      frame.removeAttribute("role");
      frame.removeAttribute("aria-label");
    }
  });
});

const bookId = document.body.dataset.textbook;
const chapters = window.TEXTBOOK_CHAPTERS?.[bookId]?.chapters;
for (const section of document.querySelectorAll("main .page[id]")) {
  const chapter = chapters?.[section.id];
  if (!chapter) continue;
  const link = document.createElement("a");
  link.className = "chapter-practice-link";
  link.href = `../#chapter-practice/${bookId}/${section.id}`;
  const label = chapter.linkLabel ?? (section.classList.contains("preview") ? "予習問題を解く" : "この章の問題を解く");
  link.textContent = `${label} →`;
  section.querySelector(".foot").before(link);
}
