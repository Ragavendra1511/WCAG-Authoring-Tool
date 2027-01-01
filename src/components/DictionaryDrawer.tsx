import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Download,
  FileSpreadsheet,
  Languages,
  Loader2,
  Printer,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X
} from 'lucide-react';
import { api } from '../api';
import type { DictionaryResult, SavedWord, UserAnnotation } from '../types';
import {
  exportStudyPackMarkdown,
  exportVocabularyCsv,
  exportVocabularyMarkdown,
  openPrintableStudyDocument
} from '../utils/studyExport';

export const DICTIONARY_LANGUAGES = [
  'Tamil',
  'Hindi',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Bengali',
  'Spanish',
  'French',
  'German',
  'Arabic',
  'Chinese (Simplified)',
  'Japanese',
  'Korean',
  'Portuguese',
  'English'
];

const LANG_STORAGE_KEY = 'cs_dict_language';

export function getSavedDictionaryLanguage(): string {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && DICTIONARY_LANGUAGES.includes(saved)) return saved;
  } catch {
    // Ignore storage issues
  }
  return 'Tamil';
}

interface DictionaryDrawerProps {
  open: boolean;
  courseTitle: string;
  currentItemKey: string | null;
  itemLabelsByKey: Record<string, string>;
  initialWord: string;
  initialContext: string;
  savedWords: SavedWord[];
  annotations: UserAnnotation[];
  onSaveWord: (input: {
    itemKey?: string;
    word: string;
    phonetic?: string;
    partOfSpeech?: string;
    targetLanguage: string;
    translation?: string;
    definition?: string;
    inContext?: string;
    example?: string;
    contextQuote?: string;
  }) => Promise<SavedWord>;
  onDeleteWord: (vocabId: string) => Promise<void>;
  onClose: () => void;
}

export function DictionaryDrawer({
  open,
  courseTitle,
  currentItemKey,
  itemLabelsByKey,
  initialWord,
  initialContext,
  savedWords,
  annotations,
  onSaveWord,
  onDeleteWord,
  onClose
}: DictionaryDrawerProps) {
  const [tab, setTab] = useState<'lookup' | 'saved'>('lookup');
  const [queryWord, setQueryWord] = useState(initialWord);
  const [contextText, setContextText] = useState(initialContext);
  const [targetLanguage, setTargetLanguage] = useState<string>(getSavedDictionaryLanguage);
  const [loading, setLoading] = useState(false);
  const [savingWord, setSavingWord] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DictionaryResult | null>(null);
  const [speakingText, setSpeakingText] = useState<string | null>(null);
  const [savedScope, setSavedScope] = useState<'all' | 'page'>('all');
  const [savedSearch, setSavedSearch] = useState('');

  const runLookup = async (wordToLookup: string, ctx: string, lang: string) => {
    const clean = wordToLookup.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.lookupDictionary({
        word: clean,
        context: ctx,
        targetLanguage: lang
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to look up word');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setSpeakingText(null);
      return;
    }
    setQueryWord(initialWord);
    setContextText(initialContext);
    if (initialWord.trim()) {
      setTab('lookup');
      void runLookup(initialWord, initialContext, targetLanguage);
    } else {
      setResult(null);
      setError(null);
    }
  }, [open, initialWord, initialContext]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const matchedSavedWord = useMemo(() => {
    if (!result) return null;
    const w = result.word.trim().toLowerCase();
    const lang = (result.targetLanguage || targetLanguage).trim().toLowerCase();
    return (
      savedWords.find(
        (item) =>
          item.word.trim().toLowerCase() === w &&
          item.targetLanguage.trim().toLowerCase() === lang
      ) || null
    );
  }, [result, savedWords, targetLanguage]);

  const filteredSavedWords = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    return savedWords.filter((item) => {
      if (savedScope === 'page' && currentItemKey && item.itemKey !== currentItemKey) {
        return false;
      }
      if (!q) return true;
      const lesson = (item.itemKey && itemLabelsByKey[item.itemKey]) || '';
      return (
        item.word.toLowerCase().includes(q) ||
        item.translation.toLowerCase().includes(q) ||
        item.definition.toLowerCase().includes(q) ||
        lesson.toLowerCase().includes(q)
      );
    });
  }, [savedWords, savedScope, savedSearch, currentItemKey, itemLabelsByKey]);

  if (!open) return null;

  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const handleSpeak = (textToSpeak: string) => {
    if (!speechSupported) return;
    const clean = textToSpeak.trim();
    if (!clean) return;

    if (speakingText === clean) {
      window.speechSynthesis.cancel();
      setSpeakingText(null);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'en-US';
    utterance.rate = 0.92;
    utterance.onend = () => setSpeakingText(null);
    utterance.onerror = () => setSpeakingText(null);
    setSpeakingText(clean);
    window.speechSynthesis.speak(utterance);
  };

  const handleLanguageChange = (nextLang: string) => {
    setTargetLanguage(nextLang);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage error
    }
    if (queryWord.trim()) {
      void runLookup(queryWord, contextText, nextLang);
    }
  };

  const handleToggleSaveResult = async () => {
    if (!result || savingWord) return;
    setSavingWord(true);
    setError(null);
    try {
      if (matchedSavedWord) {
        await onDeleteWord(matchedSavedWord.id);
      } else {
        await onSaveWord({
          itemKey: currentItemKey || '',
          word: result.word,
          phonetic: result.phonetic,
          partOfSpeech: result.partOfSpeech,
          targetLanguage: result.targetLanguage || targetLanguage,
          translation: result.translation,
          definition: result.definition,
          inContext: result.inContext,
          example: result.example || '',
          contextQuote: contextText
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update saved word');
    } finally {
      setSavingWord(false);
    }
  };

  const pageWordCount = currentItemKey
    ? savedWords.filter((w) => w.itemKey === currentItemKey).length
    : 0;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dict-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="study-drawer">
        <div className="study-drawer-header">
          <div className="modal-title-with-icon">
            <BookOpen size={18} />
            <h2 id="dict-drawer-title">AI Dictionary</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close dictionary" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="study-drawer-tabs" role="tablist" aria-label="Dictionary views">
          <button
            type="button"
            role="tab"
            id="tab-dict-lookup"
            aria-selected={tab === 'lookup'}
            className={`study-tab-btn ${tab === 'lookup' ? 'active' : ''}`}
            onClick={() => setTab('lookup')}
          >
            <Search size={14} />
            <span>Lookup</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-dict-saved"
            aria-selected={tab === 'saved'}
            className={`study-tab-btn ${tab === 'saved' ? 'active' : ''}`}
            onClick={() => setTab('saved')}
          >
            <Bookmark size={14} />
            <span>Saved Words ({savedWords.length})</span>
          </button>
        </div>

        <div className="study-drawer-body">
          {tab === 'lookup' ? (
            <>
              <form
                className="dict-search-bar"
                onSubmit={(e) => {
                  e.preventDefault();
                  void runLookup(queryWord, contextText, targetLanguage);
                }}
              >
                <div className="dict-search-input-wrap">
                  <Search size={15} className="search-icon" />
                  <input
                    type="text"
                    className="input-field dict-search-input"
                    value={queryWord}
                    onChange={(e) => setQueryWord(e.target.value)}
                    placeholder="Type or select a word..."
                    aria-label="Word to look up"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={loading || !queryWord.trim()}
                >
                  {loading ? <Loader2 size={14} className="spin" /> : <span>Define</span>}
                </button>
              </form>

              <div className="dict-lang-row">
                <label htmlFor="dict-target-lang">Translate to native language:</label>
                <select
                  id="dict-target-lang"
                  className="input-field dict-lang-select"
                  value={targetLanguage}
                  onChange={(e) => handleLanguageChange(e.target.value)}
                >
                  {DICTIONARY_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              {error ? (
                <div className="editor-error" role="alert">
                  {error}
                </div>
              ) : null}

              {loading ? (
                <div className="dict-loading-box" role="status">
                  <Loader2 size={18} className="spin" />
                  <span>Looking up meaning &amp; context...</span>
                </div>
              ) : null}

              {!loading && result ? (
                <div className="dict-result-stack">
                  <div className="dict-word-hero">
                    <div className="dict-word-heading">
                      <h3>{result.word}</h3>
                      <div className="dict-meta-pills">
                        {result.partOfSpeech ? (
                          <span className="dict-pos-pill">{result.partOfSpeech}</span>
                        ) : null}
                        {result.phonetic ? (
                          <span className="dict-phonetic">{result.phonetic}</span>
                        ) : null}
                        {result.cached ? <span className="dict-cache-pill">Instant cache</span> : null}
                      </div>
                    </div>

                    <div className="dict-hero-actions">
                      <button
                        type="button"
                        id="btn-dict-listen"
                        className={`btn btn-sm ${speakingText === result.word ? 'btn-primary' : 'btn-secondary'}`}
                        disabled={!speechSupported}
                        title={
                          speechSupported
                            ? 'Listen to pronunciation'
                            : 'Speech synthesis is not supported in this browser'
                        }
                        onClick={() => handleSpeak(result.word)}
                      >
                        {speakingText === result.word ? <Square size={13} /> : <Volume2 size={15} />}
                        <span>{speakingText === result.word ? 'Stop' : 'Listen'}</span>
                      </button>

                      <button
                        type="button"
                        id="btn-dict-save"
                        className={`btn btn-sm ${matchedSavedWord ? 'btn-completed' : 'btn-secondary'}`}
                        disabled={savingWord}
                        aria-pressed={Boolean(matchedSavedWord)}
                        title={
                          matchedSavedWord
                            ? 'Saved to course vocabulary (click to remove)'
                            : 'Save word and meaning to this course'
                        }
                        onClick={() => void handleToggleSaveResult()}
                      >
                        {matchedSavedWord ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
                        <span>{matchedSavedWord ? 'Saved' : 'Save'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="dict-section-card translation">
                    <div className="dict-section-label">
                      <Languages size={14} aria-hidden="true" />
                      <span>Translation ({result.targetLanguage})</span>
                    </div>
                    <p className="dict-translation-text">{result.translation || '—'}</p>
                  </div>

                  <div className="dict-section-card">
                    <div className="dict-section-label">
                      <BookOpen size={14} aria-hidden="true" />
                      <span>Definition</span>
                    </div>
                    <p className="dict-body-text">{result.definition || '—'}</p>
                    {result.example ? (
                      <p className="dict-example-text">
                        <strong>Example:</strong> &ldquo;{result.example}&rdquo;
                      </p>
                    ) : null}
                  </div>

                  <div className="dict-section-card context">
                    <div className="dict-section-label">
                      <Sparkles size={14} aria-hidden="true" />
                      <span>In Content (Lesson Context)</span>
                    </div>
                    <p className="dict-body-text">{result.inContext || '—'}</p>
                    {contextText ? (
                      <blockquote className="dict-context-quote">{contextText}</blockquote>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {!loading && !result && !error ? (
                <div className="dict-empty-hint">
                  Select any word inside the lesson or type a word above to view its pronunciation,{' '}
                  <strong>{targetLanguage}</strong> translation, definition, and meaning in context.
                  Click <strong>Save</strong> to build your exportable course glossary.
                </div>
              ) : null}
            </>
          ) : (
            <>
              {savedWords.length > 0 ? (
                <>
                  <div className="study-export-bar" role="group" aria-label="Export saved words">
                    <span className="study-export-label">Export:</span>
                    <button
                      type="button"
                      id="btn-export-vocab-md"
                      className="btn btn-ghost btn-sm"
                      title="Download saved vocabulary as Markdown"
                      onClick={() => exportVocabularyMarkdown(courseTitle, savedWords, itemLabelsByKey)}
                    >
                      <Download size={13} />
                      <span>.md</span>
                    </button>
                    <button
                      type="button"
                      id="btn-export-vocab-csv"
                      className="btn btn-ghost btn-sm"
                      title="Download saved vocabulary as CSV (Excel / Anki)"
                      onClick={() => exportVocabularyCsv(courseTitle, savedWords, itemLabelsByKey)}
                    >
                      <FileSpreadsheet size={13} />
                      <span>.csv</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      title="Print or Save as PDF"
                      onClick={() =>
                        openPrintableStudyDocument(
                          'Saved Vocabulary',
                          courseTitle,
                          [],
                          savedWords,
                          itemLabelsByKey
                        )
                      }
                    >
                      <Printer size={13} />
                      <span>Print</span>
                    </button>
                    {annotations.length > 0 ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        title="Download Notes & Saved Words together as Study Pack (.md)"
                        onClick={() =>
                          exportStudyPackMarkdown(courseTitle, annotations, savedWords, itemLabelsByKey)
                        }
                      >
                        <Download size={13} />
                        <span>Study Pack</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="dict-search-input-wrap">
                    <Search size={15} className="search-icon" />
                    <input
                      type="text"
                      className="input-field dict-search-input"
                      value={savedSearch}
                      onChange={(e) => setSavedSearch(e.target.value)}
                      placeholder="Filter saved words or meanings..."
                      aria-label="Filter saved words"
                    />
                  </div>

                  <div className="notes-scope-row" role="group" aria-label="Filter saved words by scope">
                    <button
                      type="button"
                      className={`preset-chip ${savedScope === 'all' ? 'active' : ''}`}
                      onClick={() => setSavedScope('all')}
                    >
                      All Course ({savedWords.length})
                    </button>
                    {currentItemKey ? (
                      <button
                        type="button"
                        className={`preset-chip ${savedScope === 'page' ? 'active' : ''}`}
                        onClick={() => setSavedScope('page')}
                      >
                        This Page ({pageWordCount})
                      </button>
                    ) : null}
                  </div>
                </>
              ) : null}

              {filteredSavedWords.length === 0 ? (
                <div className="dict-empty-hint">
                  {savedWords.length === 0
                    ? 'No saved words in this course yet. Look up a word in the Lookup tab and click Save to build your exportable glossary.'
                    : 'No saved words match your current filter.'}
                </div>
              ) : (
                <div className="notes-list">
                  {filteredSavedWords.map((item) => {
                    const lessonLabel = item.itemKey ? itemLabelsByKey[item.itemKey] || 'Lesson' : '';
                    const isSpeaking = speakingText === item.word;
                    return (
                      <article key={item.id} className="vocab-card">
                        <div className="vocab-card-top">
                          <div className="vocab-card-title-row">
                            <strong>{item.word}</strong>
                            {item.partOfSpeech ? (
                              <span className="dict-pos-pill">{item.partOfSpeech}</span>
                            ) : null}
                            {item.phonetic ? (
                              <span className="dict-phonetic">{item.phonetic}</span>
                            ) : null}
                          </div>
                          <div className="note-card-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              disabled={!speechSupported}
                              title={isSpeaking ? 'Stop pronunciation' : 'Listen to pronunciation'}
                              aria-label={`Listen to ${item.word}`}
                              onClick={() => handleSpeak(item.word)}
                            >
                              {isSpeaking ? <Square size={13} /> : <Volume2 size={14} />}
                            </button>
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="Remove saved word"
                              aria-label={`Remove ${item.word}`}
                              onClick={() => void onDeleteWord(item.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {item.translation ? (
                          <div className="vocab-translation">
                            <span className="vocab-lang-badge">{item.targetLanguage}</span>
                            <span>{item.translation}</span>
                          </div>
                        ) : null}

                        {item.definition ? <p className="vocab-body">{item.definition}</p> : null}

                        {item.inContext ? (
                          <p className="vocab-context">
                            <strong>In Content:</strong> {item.inContext}
                          </p>
                        ) : null}

                        {item.example ? (
                          <p className="dict-example-text">
                            <strong>Example:</strong> &ldquo;{item.example}&rdquo;
                          </p>
                        ) : null}

                        {lessonLabel ? <span className="note-page-chip">{lessonLabel}</span> : null}
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
