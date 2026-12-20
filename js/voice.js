(function (global) {
  const Salit = (global.Salit = global.Salit || {});

  const SpeechRecognition = global.SpeechRecognition || global.webkitSpeechRecognition;

  let recognition = null;
  let isListening = false;
  let finalBuffer = '';

  function isSupported() {
    return Boolean(SpeechRecognition);
  }

  function start({ onStart, onInterim, onResult, onEnd, onError }) {
    if (!SpeechRecognition) {
      if (onError) onError('הדפדפן לא תומך בהכתבה קולית. מומלץ Chrome או Safari.');
      return false;
    }

    if (isListening) {
      stop();
      return false;
    }

    finalBuffer = '';
    recognition = new SpeechRecognition();
    recognition.lang = 'he-IL';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isListening = true;
      if (onStart) onStart();
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalBuffer += (finalBuffer ? ', ' : '') + transcript.trim();
        } else {
          interim += transcript;
        }
      }
      const combined = [finalBuffer, interim.trim()].filter(Boolean).join(' ');
      if (onInterim) onInterim(combined);
    };

    recognition.onerror = (event) => {
      let msg = 'שגיאה בהכתבה הקולית';
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        msg = 'נדרשת הרשאת מיקרופון כדי להכתיב פריטים';
      } else if (event.error === 'no-speech') {
        msg = 'לא נקלט דיבור, נסה שוב';
      } else if (event.error === 'network') {
        msg = 'נדרש חיבור אינטרנט לזיהוי דיבור';
      }
      if (onError) onError(msg);
    };

    recognition.onend = () => {
      const wasListening = isListening;
      isListening = false;
      const resultText = finalBuffer.trim();
      finalBuffer = '';
      if (wasListening && resultText && onResult) {
        onResult(resultText);
      }
      if (onEnd) onEnd();
    };

    try {
      recognition.start();
      return true;
    } catch (e) {
      isListening = false;
      if (onError) onError('לא ניתן להפעיל מיקרופון כרגע');
      return false;
    }
  }

  function stop() {
    if (recognition && isListening) {
      try {
        recognition.stop();
      } catch {}
    }
  }

  function active() {
    return isListening;
  }

  Salit.voice = {
    isSupported,
    start,
    stop,
    active
  };
})(window);
