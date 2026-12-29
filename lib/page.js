// The one part of BYTE that runs in YouTube's own world ("world": "MAIN" in the
// manifest), because only there can it be asked two things (KIV-118):
//   1. Whose is this video? A card made by several channels names them only in
//      YouTube's data, not on the card.
//   2. Send this feedback code. YouTube's own code sends it, signed in as you
//      are, so BYTE never sees or needs your login.
// It does nothing until content.js asks, with an event on the page. What goes
// across is text (JSON), the one thing both browsers let through.
(() => {
  'use strict';
  const answer = (name, data) => document.dispatchEvent(new CustomEvent(name, { detail: JSON.stringify(data) }));

  // The channels of a card: [{ name, url, id, pic }], or [].
  function people(card) {
    const image = card.rawProps?.data?.()?.content?.lockupViewModel?.metadata?.lockupMetadataViewModel?.image;
    const items = image?.avatarStackViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand?.showDialogCommand?.panelLoadingStrategy?.inlineContent?.dialogViewModel?.customContent?.listViewModel?.listItems || [];
    return items.map(({ listItemViewModel: item }) => {
      const go = item?.rendererContext?.commandContext?.onTap?.innertubeCommand;
      return { name: item?.title?.content, url: go?.commandMetadata?.webCommandMetadata?.url, id: go?.browseEndpoint?.browseId, pic: item?.leadingAccessory?.avatarViewModel?.image?.sources?.[0]?.url };
    });
  }
  window.addEventListener('byte-people', e => {
    let found = [];
    try { found = people(e.target); } catch (_) { /* YouTube changed: BYTE goes by the names on the card */ }
    answer('byte-people-are', found);
  });

  // Told only when YouTube answers that it took it.
  window.addEventListener('byte-tell', async e => {
    let ask = {}, ok = false;
    try {
      ask = JSON.parse(e.detail);
      const app = document.querySelector('ytd-app'), returnValue = [];
      const command = { commandMetadata: { webCommandMetadata: { sendPost: true, apiUrl: '/youtubei/v1/feedback' } }, feedbackEndpoint: { feedbackToken: String(ask.code) } };
      app.dispatchEvent(new CustomEvent('yt-action', { bubbles: true, composed: true, detail: { actionName: 'yt-service-request', args: [app, command], optionalAction: false, returnValue } }));
      const said = await returnValue[0].ajaxPromise;
      ok = said.data.feedbackResponses[0].isProcessed === true;
    } catch (_) { /* not told */ }
    answer('byte-told', { n: ask.n, ok });
  });
})();
