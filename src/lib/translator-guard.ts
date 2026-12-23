// WHAT KEEPS A TRANSLATED PAGE ALIVE.
//
// Some students let the browser translate the page. The translator takes every
// piece of text off it and puts a <font> with its own words there. React still
// holds the old piece. When it takes that piece away later, or puts something in
// front of it, the browser answers "not a child of this node", and the student
// loses the whole screen. The live Errors page had seven of those.
//
// So the two calls React makes are taught to forgive that one mistake:
//
//   removeChild    a node that stands somewhere else is taken from there, and the
//                  translator's <font> goes too when it holds nothing else.
//   insertBefore   the new node goes in front of the <font> that took the text's
//                  place, or to the end when nobody can say where that was.
//
// A text that is gone altogether is looked for by its <font>. When the parent has
// one, that is the one. When it has two, both stay: old words that stand there a
// moment too long are better than words that vanish.
//
// EVERY OTHER MISTAKE STILL FAILS as it always did, and a page that nobody
// translates goes straight through to the browser. The Errors page still knows
// this fault ("translator" in src/instrumentation.ts): a new record of it comes
// from a page that was open since before this guard, or from a hole in it.
//
// It is a text and not a function because the root layout writes it into the page
// itself, as its first script: a file of its own would be one more thing to wait
// for. tests/translator-guard.test.ts runs this very text.
export const TRANSLATOR_GUARD = `(function () {
  var proto = Node.prototype, remove = proto.removeChild, insert = proto.insertBefore;
  function lost(node, parent) {
    return node instanceof Node && node.parentNode !== parent;
  }
  function translation(parent) {
    var found = null;
    for (var node = parent.firstChild; node; node = node.nextSibling) {
      if (node.nodeName !== "FONT") continue;
      if (found) return null;
      found = node;
    }
    return found;
  }
  function whereIs(node, parent) {
    return node.parentNode || node.nodeType !== 3 ? node : translation(parent);
  }
  proto.removeChild = function (child) {
    if (!lost(child, this)) return remove.apply(this, arguments);
    var node = whereIs(child, this), up = node && node.parentNode;
    while (up && up !== this && up.nodeName === "FONT" && up.childNodes.length === 1) {
      node = up;
      up = node.parentNode;
    }
    if (up) remove.call(up, node);
    return child;
  };
  proto.insertBefore = function (node, before) {
    if (!lost(before, this)) return insert.apply(this, arguments);
    var at = whereIs(before, this);
    while (at && at.parentNode !== this) at = at.parentNode;
    return insert.call(this, node, at);
  };
})();`;
