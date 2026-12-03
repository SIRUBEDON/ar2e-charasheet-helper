// Legacy suites used synchronous confirm doubles. Drive the replacement panel
// choice with the same decision; activation and real clicks are tested in round7.
function install() {
  window.__fileSaveTestDriver?.disconnect();
  window.__fileSaveTestDriver = new MutationObserver(() => {
    for (const section of document.querySelectorAll('.ytar2e-file-save:not([data-test-driven])')) {
      section.dataset.testDriven = 'true';
      const accept = window.confirm(section.textContent);
      section.querySelectorAll('button')[accept ? 0 : 1].click();
    }
  });
  window.__fileSaveTestDriver.observe(document.body, { childList: true, subtree: true });
}
module.exports = { install };
