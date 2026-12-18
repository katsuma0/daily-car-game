// Runs before the game's own code, as a plain script, so it works even when that code doesn't.
// If the game never gets going (a file went missing halfway through an update, the connection
// dropped, the browser is too old), this says so, instead of leaving "Lifting the garage door..."
// up forever.

(function () {
  var root = document.documentElement;
  var spoke = false;

  // js/app.js adds is-ready once a game is on the table, and is-stuck when it has put up
  // an error of its own.
  function settled() {
    return root.classList.contains('is-ready') || root.classList.contains('is-stuck');
  }

  function speak(text, retry) {
    var message = document.getElementById('message');
    if (spoke || settled() || !message) return;
    spoke = true;
    message.textContent = text;
    if (!retry) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.id = 'retry-button';
    button.className = 'button button-secondary';
    button.textContent = 'Try again';
    button.addEventListener('click', function () {
      location.reload();
    });
    message.appendChild(document.createTextNode(' '));
    message.appendChild(button);
  }

  function failed() {
    if (location.protocol === 'file:') {
      // Most browsers won't run the game's scripts from a file on disk.
      speak("The game can't run straight from a file. Start it with a web server (npm start).", false);
    } else {
      speak("Part of the game didn't load.", true);
    }
  }

  // A script that couldn't be fetched shows up here with the <script> tag as its target.
  // A script that arrived but broke shows up with the window as its target.
  window.addEventListener(
    'error',
    function (event) {
      var target = event.target;
      if ((target && target.tagName === 'SCRIPT') || target === window) failed();
    },
    true,
  );
  window.addEventListener('unhandledrejection', failed);

  document.addEventListener('DOMContentLoaded', function () {
    // The game is written as JavaScript modules. A browser that doesn't know them skips it without a word.
    if (!('noModule' in document.createElement('script'))) {
      speak('This browser is too old to run the game. Sorry about that.', false);
    }
  });

  // Nothing went wrong that I can see, but nothing's happening either.
  setTimeout(function () {
    speak('This is taking a while. Slow connection, maybe.', true);
  }, 12000);
})();
