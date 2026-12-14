/*
 * Text that may be cut off with "..." by CSS. When the pointer enters it,
 * it checks whether the text is actually clipped and shows the full text
 * as a tooltip only in that case.
 */
export default function ClippedText({ as: Tag = "span", className, children }) {
  function updateTitle(event) {
    const element = event.currentTarget;
    const clipped =
      element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight + 1;
    element.title = clipped ? element.textContent : "";
  }

  return (
    <Tag className={className} onMouseEnter={updateTitle}>
      {children}
    </Tag>
  );
}
