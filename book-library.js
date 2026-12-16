export function initBookLibrary(ctx) {
  const DEFAULT_CATEGORIES = [
    'Mindset & Leadership',
    'Personal Development',
    'Health & Wellness',
    'Business & Leadership'
  ];

  const FIRST_BOOK_ID = 'how-to-win-friends-and-influence-people';
  const FIRST_BOOK_TITLE = 'How to Win Friends and Influence People';
  const FIRST_BOOK_AUTHOR = 'Dale Carnegie';

  const FIRST_BOOK_PDF_BASE = '/books/chapter-';
  const FIRST_BOOK_FRONT_MATTER = [
    { id: 'fm01', title: 'Cover and Contents', pageCount: 3, url: '/books/front-01-cover-and-contents.pdf', order: 1 },
    { id: 'fm02', title: 'About the Author and Book Overview', pageCount: 5, url: '/books/front-02-about-the-author.pdf', order: 2 },
    { id: 'fm03', title: 'Preface to the Revised Edition', pageCount: 2, url: '/books/front-03-preface.pdf', order: 3 },
    { id: 'fm04', title: 'How This Book Was Written — and Why', pageCount: 6, url: '/books/front-04-how-this-book-was-written.pdf', order: 4 },
    { id: 'fm05', title: 'Nine Suggestions on How to Get the Most Out of This Book', pageCount: 5, url: '/books/front-05-nine-suggestions.pdf', order: 5 }
  ];

  const FIRST_BOOK_CHAPTERS = [
    { id: 'ch01', title: "Chapter 1 — If You Want to Gather Honey, Don't Kick Over the Beehive", expectedPages: 12 },
    { id: 'ch02', title: 'Chapter 2 — The Big Secret of Dealing with People', expectedPages: 11 },
    { id: 'ch03', title: 'Chapter 3 — He Who Can Do This Has the Whole World with Him', expectedPages: 15 },
    { id: 'ch04', title: "Chapter 1 — Do This and You'll Be Welcome Anywhere", expectedPages: 11 },
    { id: 'ch05', title: 'Chapter 2 — A Simple Way to Make a Good First Impression', expectedPages: 7 },
    { id: 'ch06', title: "Chapter 3 — If You Don't Do This, You Are Headed for Trouble", expectedPages: 7 },
    { id: 'ch07', title: 'Chapter 4 — An Easy Way to Become a Good Conversationalist', expectedPages: 6 },
    { id: 'ch08', title: 'Chapter 5 — How to Interest People', expectedPages: 6 },
    { id: 'ch09', title: 'Chapter 6 — How to Make People Like You Instantly', expectedPages: 11 },
    { id: 'ch10', title: "Chapter 1 — You Can't Win an Argument", expectedPages: 6 },
    { id: 'ch11', title: 'Chapter 2 — A Sure Way of Making Enemies and How to Avoid It', expectedPages: 10 },
    { id: 'ch12', title: "Chapter 3 — If You're Wrong, Admit It", expectedPages: 7 },
    { id: 'ch13', title: 'Chapter 4 — A Drop of Honey', expectedPages: 7 },
    { id: 'ch14', title: 'Chapter 5 — The Secret of Socrates', expectedPages: 5 },
    { id: 'ch15', title: 'Chapter 6 — The Safety Valve in Handling Complaints', expectedPages: 4 },
    { id: 'ch16', title: 'Chapter 7 — How to Get Cooperation', expectedPages: 6 },
    { id: 'ch17', title: 'Chapter 8 — A Formula That Will Work Wonders for You', expectedPages: 5 },
    { id: 'ch18', title: 'Chapter 9 — What Everybody Wants', expectedPages: 7 },
    { id: 'ch19', title: 'Chapter 10 — An Appeal That Everybody Likes', expectedPages: 5 },
    { id: 'ch20', title: "Chapter 11 — The Movies Do It. TV Does It. Why Don't You Do It?", expectedPages: 4 },
    { id: 'ch21', title: 'Chapter 12 — When Nothing Else Works, Try This', expectedPages: 3 },
    { id: 'ch22', title: 'Chapter 1 — If You Must Find Fault, This Is the Way to Begin', expectedPages: 5 },
    { id: 'ch23', title: 'Chapter 2 — How to Criticise and Not Be Hated for It', expectedPages: 4 },
    { id: 'ch24', title: 'Chapter 3 — Talk About Your Own Mistakes First', expectedPages: 4 },
    { id: 'ch25', title: 'Chapter 4 — No One Likes to Take Orders', expectedPages: 2 },
    { id: 'ch26', title: 'Chapter 5 — Let the Other Person Save Face', expectedPages: 4 },
    { id: 'ch27', title: 'Chapter 6 — How to Spur People On to Success', expectedPages: 5 },
    { id: 'ch28', title: 'Chapter 7 — Give a Dog a Good Name', expectedPages: 4 },
    { id: 'ch29', title: 'Chapter 8 — Make the Fault Seem Easy to Correct', expectedPages: 4 },
    { id: 'ch30', title: 'Chapter 9 — Making People Glad to Do What You Want', expectedPages: 5 }
  ];

  const DEFAULT_BOOKS = [{
    id: FIRST_BOOK_ID,
    title: FIRST_BOOK_TITLE,
    author: FIRST_BOOK_AUTHOR,
    category: 'Mindset & Leadership',
    description: '30 chapters, with the preface, introduction and reading guide kept separately.',
    frontMatter: FIRST_BOOK_FRONT_MATTER,
    chapters: FIRST_BOOK_CHAPTERS.map((chapter, index) => ({
      id: chapter.id,
      title: chapter.title,
      pageCount: chapter.expectedPages,
      url: FIRST_BOOK_PDF_BASE + String(index + 1).padStart(2, '0') + '.pdf',
      storagePath: '',
      order: index + 1
    }))
  }];

  let categories = DEFAULT_CATEGORIES.slice();
  let books = JSON.parse(JSON.stringify(DEFAULT_BOOKS));
  let selectedCategory = 'All';
  let selectedBookId = '';
  let shuffledPick = null;
  let unsubscribe = null;
  let reader = null;
  const READING_SECONDS_PER_PAGE = 20;

  const esc = function(value) {
    return ctx.escapeHtml ? ctx.escapeHtml(String(value == null ? '' : value)) : String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  const slug = function(value) {
    return String(value || '').normalize('NFKD').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
  };

  const isFirstBookRecord = function(book) {
    return !!book && (book.id === FIRST_BOOK_ID || slug(book.title) === FIRST_BOOK_ID);
  };

  const firstBookChapterUrl = function(chapter) {
    const match = /^ch(\d{2})$/.exec(String(chapter && chapter.id || ''));
    return match ? FIRST_BOOK_PDF_BASE + match[1] + '.pdf' : (chapter && chapter.url || '');
  };

  const allChapters = function() {
    return books.flatMap(function(book) {
      return (book.chapters || []).map(function(chapter) {
        return { book: book, chapter: chapter };
      });
    });
  };

  const progressKey = function(chapter) {
    return 'book_' + String(chapter.id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  };

  const chapterProgress = function(chapter) {
    const map = ctx.state.profile.tvWatchProgress || {};
    return map[progressKey(chapter)] || {};
  };

  const progressCounts = function(chapter) {
    const progress = chapterProgress(chapter);
    const credited = Array.isArray(progress.creditedPages) ? progress.creditedPages : [];
    const pageCount = Number(chapter.pageCount || chapter.expectedPages || progress.pageCount || 0);
    return {
      read: credited.length,
      total: pageCount,
      seconds: Number(progress.totalSeconds || 0),
      currentPage: Number(progress.currentPage || 1),
      credited: credited
    };
  };

  const formatTime = function(seconds) {
    const value = Math.max(0, Math.floor(Number(seconds || 0)));
    const mins = Math.floor(value / 60);
    const secs = value % 60;
    return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
  };

  function getDailyPick() {
    const items = allChapters();
    if (!items.length) return null;
    if (shuffledPick) {
      const found = items.find(function(item) {
        return item.book.id === shuffledPick.bookId && item.chapter.id === shuffledPick.chapterId;
      });
      if (found) return found;
    }
    const seed = Number(String(ctx.getTodayKey()).replace(/-/g, '')) || 0;
    return items[seed % items.length];
  }

  function renderTodayCard() {
    const item = getDailyPick();
    const title = document.getElementById('library-today-title');
    const meta = document.getElementById('library-today-meta');
    const open = document.getElementById('library-today-open');
    const badge = document.getElementById('library-today-badge');
    if (!title || !meta || !open) return;
    if (!item) {
      title.textContent = 'Add your first book to begin';
      meta.textContent = 'Your daily reading will appear here.';
      open.disabled = true;
      return;
    }
    title.textContent = item.chapter.title;
    meta.textContent = item.book.title + ' · ' + (item.chapter.pageCount || item.chapter.expectedPages || '—') + ' pages';
    open.disabled = false;
    if (badge) badge.textContent = shuffledPick ? 'SHUFFLED READING PICK' : "TODAY'S RECOMMENDED READING";
  }

  function renderCategories() {
    const bar = document.getElementById('library-category-strip');
    if (!bar) return;
    const options = ['All'].concat(categories);
    bar.innerHTML = options.map(function(category) {
      return '<button type="button" class="library-category-pill ' + (selectedCategory === category ? 'active' : '') +
        '" data-category="' + esc(category) + '" onclick="setBookCategory(this.dataset.category)">' + esc(category) + '</button>';
    }).join('');
  }

  function renderBookShelf() {
    const content = document.getElementById('library-content');
    if (!content) return;
    const filtered = books.filter(function(book) {
      return selectedCategory === 'All' || book.category === selectedCategory;
    });
    if (!filtered.length) {
      content.innerHTML = '<div class="library-empty"><div class="text-3xl mb-2">📚</div><b>No books in this category yet</b><p>More books can be added by the administrator.</p></div>';
      return;
    }
    content.innerHTML = filtered.map(function(book) {
      const chapters = book.chapters || [];
      const read = chapters.reduce(function(total, chapter) { return total + progressCounts(chapter).read; }, 0);
      const pages = chapters.reduce(function(total, chapter) { return total + progressCounts(chapter).total; }, 0);
      const hasFiles = chapters.some(function(chapter) { return !!chapter.url; });
      return '<button type="button" class="library-book-card" data-book-id="' + esc(book.id) + '" onclick="openBookDetails(this.dataset.bookId)">' +
        '<span class="library-book-cover">📖</span>' +
        '<span class="library-book-copy"><b>' + esc(book.title) + '</b><small>' + esc(book.author || 'Author not listed') + ' · ' +
        esc(book.category || 'Uncategorised') + '</small><span class="library-book-progress">' +
        chapters.length + ' chapters · ' + (pages ? read + '/' + pages + ' pages read' : 'page totals appear after import') +
        '</span></span><span class="library-book-arrow">›</span>' +
        (hasFiles ? '' : '<span class="library-book-pending">PDFs to import</span>') + '</button>';
    }).join('');
  }

  function renderBookDetails(book) {
    const content = document.getElementById('library-content');
    if (!content) return;
    const chapters = (book.chapters || []).slice().sort(function(a, b) { return Number(a.order || 0) - Number(b.order || 0); });
    const totalRead = chapters.reduce(function(total, chapter) { return total + progressCounts(chapter).read; }, 0);
    const totalPages = chapters.reduce(function(total, chapter) { return total + progressCounts(chapter).total; }, 0);
    let html = '<div class="library-detail-head"><button type="button" class="library-back-button" onclick="backToBookShelf()">← All books</button>' +
      '<div class="library-detail-category">' + esc(book.category || 'Book') + '</div><h3>' + esc(book.title) + '</h3>' +
      '<p>' + esc(book.author || '') + '</p><div class="library-detail-summary">' + chapters.length + ' chapters · ' +
      (totalPages ? totalRead + ' / ' + totalPages + ' pages read' : 'Reading starts below') + '</div></div>';

    const frontMatter = (book.frontMatter || []).slice().sort(function(a, b) { return Number(a.order || 0) - Number(b.order || 0); });
    if (frontMatter.length) {
      html += '<div class="px-1 pt-1"><div class="text-[9px] font-black uppercase tracking-widest text-amber-800">Before You Begin</div><div class="text-[8px] text-slate-500 mt-0.5">Preface, introduction and reading guide — kept separate from chapter shuffle.</div></div>';
      html += frontMatter.map(function(item, index) {
        const p = progressCounts(item);
        return '<button type="button" class="library-chapter-row" data-book-id="' + esc(book.id) +
          '" data-chapter-id="' + esc(item.id) + '" onclick="openBookChapter(this.dataset.bookId,this.dataset.chapterId)">' +
          '<span class="library-chapter-number">R' + String(index + 1).padStart(2, '0') + '</span>' +
          '<span class="library-chapter-copy"><b>' + esc(item.title) + '</b><small>' +
          (item.url ? (p.read + ' / ' + (p.total || item.pageCount || '—') + ' pages read · ' + formatTime(p.seconds)) : 'PDF not available') +
          '</small></span><span class="library-chapter-xp">' + p.read + ' XP</span><span class="library-chapter-arrow">›</span></button>';
      }).join('');
    }

    html += '<div class="px-1 pt-2"><div class="text-[9px] font-black uppercase tracking-widest text-emerald-900">Chapters · ' + chapters.length + '</div><div class="text-[8px] text-slate-500 mt-0.5">Shuffle and daily reading select from chapters only.</div></div>';
    html += chapters.map(function(chapter, index) {
      const p = progressCounts(chapter);
      const hasFile = !!(isFirstBookRecord(book) ? firstBookChapterUrl(chapter) : chapter.url);
      const complete = p.total > 0 && p.read >= p.total;
      return '<button type="button" class="library-chapter-row ' + (complete ? 'complete' : '') + '" data-book-id="' + esc(book.id) +
        '" data-chapter-id="' + esc(chapter.id) + '" onclick="openBookChapter(this.dataset.bookId,this.dataset.chapterId)">' +
        '<span class="library-chapter-number">' + String(index + 1).padStart(2, '0') + '</span>' +
        '<span class="library-chapter-copy"><b>' + esc(chapter.title) + '</b><small>' +
        (hasFile ? (p.read + ' / ' + (p.total || '—') + ' pages read · ' + formatTime(p.seconds)) : 'Waiting for chapter PDF upload') +
        '</small></span><span class="library-chapter-xp">' + p.read + ' XP</span><span class="library-chapter-arrow">' +
        (complete ? '✓' : hasFile ? '›' : '＋') + '</span></button>';
    }).join('');
    content.innerHTML = html;
  }

  function renderBookLibrary() {
    const admin = document.getElementById('library-admin-tools');
    if (admin) admin.classList.toggle('hidden', !ctx.isAdminUser());
    const categorySelect = document.getElementById('library-import-category');
    if (categorySelect) {
      const chosen = categorySelect.value || categories[0] || 'Mindset & Leadership';
      categorySelect.innerHTML = categories.map(function(category) {
        return '<option value="' + esc(category) + '">' + esc(category) + '</option>';
      }).join('');
      categorySelect.value = categories.includes(chosen) ? chosen : (categories[0] || '');
    }
    renderTodayCard();
    renderCategories();
    const selected = books.find(function(book) { return book.id === selectedBookId; });
    if (selected) renderBookDetails(selected);
    else renderBookShelf();
  }

  function openBookDetails(bookId) {
    selectedBookId = String(bookId || '');
    renderBookLibrary();
    const content = document.getElementById('library-content');
    if (content) content.scrollTop = 0;
  }

  function backToBookShelf() {
    selectedBookId = '';
    renderBookLibrary();
  }

  function setBookCategory(category) {
    selectedCategory = categories.includes(category) || category === 'All' ? category : 'All';
    selectedBookId = '';
    renderBookLibrary();
  }

  async function saveLibraryConfig() {
    if (!ctx.db || !ctx.state.user || !ctx.isAdminUser()) throw new Error('Administrator access is required to save the Library.');
    const ref = ctx.doc(ctx.db, 'artifacts', ctx.appId, 'public', 'data', 'eagle_config', 'book_library');
    await ctx.setDoc(ref, {
      version: 1,
      categories: categories,
      books: books,
      updatedAt: Date.now(),
      updatedBy: ctx.state.user.email || ''
    }, { merge: false });
  }

  async function addBookCategory() {
    if (!ctx.isAdminUser()) return ctx.showToast('Only the verified administrator can add categories.', '🔒');
    const input = document.getElementById('library-new-category');
    const value = String(input && input.value || '').trim().slice(0, 48);
    if (!value) return ctx.showToast('Enter a category name first.', '📚');
    if (categories.some(function(item) { return item.toLowerCase() === value.toLowerCase(); })) {
      return ctx.showToast('That category already exists.', '📚');
    }
    categories.push(value);
    try {
      await saveLibraryConfig();
      if (input) input.value = '';
      renderBookLibrary();
      ctx.showToast('Library category added.', '✅');
    } catch (error) {
      categories = categories.filter(function(item) { return item !== value; });
      ctx.showToast('Could not save the category. Check admin access.', '⚠️');
      console.error('Library category save failed:', error);
    }
  }

  function pdfPageCount(buffer, fallback) {
    const pdfjs = window.pdfjsLib;
    if (!pdfjs || !pdfjs.getDocument) return Promise.resolve(Number(fallback || 0));
    try {
      if (pdfjs.GlobalWorkerOptions) {
        pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      }
      return pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise.then(function(pdf) {
        const count = pdf.numPages;
        try { pdf.destroy(); } catch (_) {}
        return count;
      }).catch(function() { return Number(fallback || 0); });
    } catch (_) {
      return Promise.resolve(Number(fallback || 0));
    }
  }

  async function importBookZip() {
    if (!ctx.isAdminUser() || !ctx.state.user) return ctx.showToast('Only the verified administrator can add books.', '🔒');
    const titleInput = document.getElementById('library-import-title');
    const categoryInput = document.getElementById('library-import-category');
    const fileInput = document.getElementById('library-import-zip');
    const status = document.getElementById('library-import-status');
    const title = String(titleInput && titleInput.value || '').trim().slice(0, 120);
    const category = String(categoryInput && categoryInput.value || 'Mindset & Leadership').trim();
    const zipFile = fileInput && fileInput.files && fileInput.files[0];
    if (!title) {
      if (status) status.textContent = 'Enter the book title first.';
      return;
    }
    if (!zipFile || !/\.zip$/i.test(zipFile.name)) {
      if (status) status.textContent = 'Choose the chapter ZIP file.';
      return;
    }
    if (!window.JSZip || !window.pdfjsLib) {
      if (status) status.textContent = 'The PDF/ZIP tools are still loading. Refresh and try again.';
      return;
    }

    const bookId = slug(title) || ('book-' + Date.now());
    const isFirstBook = bookId === FIRST_BOOK_ID;
    const baseChapters = isFirstBook ? FIRST_BOOK_CHAPTERS : [];
    const importedChapters = [];
    const button = document.getElementById('library-import-button');
    if (button) button.disabled = true;
    if (status) status.textContent = 'Opening ZIP…';

    try {
      const zip = await window.JSZip.loadAsync(zipFile);
      const entries = Object.keys(zip.files).filter(function(path) {
        return !zip.files[path].dir && /\.pdf$/i.test(path);
      }).sort(function(a, b) {
        return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
      });
      if (!entries.length) throw new Error('No PDF chapters were found in this ZIP.');
      if (isFirstBook && entries.length !== 30) {
        throw new Error('This book should contain exactly 30 chapter PDFs. Found ' + entries.length + '. Please select the complete chapter ZIP.');
      }

      for (let index = 0; index < entries.length; index++) {
        const zipPath = entries[index];
        const originalName = zipPath.split('/').pop();
        const buffer = await zip.files[zipPath].async('arraybuffer');
        const expected = baseChapters[index];
        const fallbackPages = expected ? expected.expectedPages : 0;
        const pageCount = await pdfPageCount(buffer, fallbackPages);
        const chapterTitle = expected ? expected.title : originalName
          .replace(/\.pdf$/i, '').replace(/^\d+\s*[-_. ]+\s*/, '').replace(/[_]+/g, ' ').trim();
        const chapterId = expected ? expected.id : ('ch' + String(index + 1).padStart(2, '0') + '-' + slug(chapterTitle));
        const uploadFile = new File([buffer], originalName, { type: 'application/pdf' });
        if (status) status.textContent = 'Uploading chapter ' + (index + 1) + ' of ' + entries.length + ' · ' + chapterTitle;
        const saved = await ctx.uploadAdminResourceFile(uploadFile, 'books/' + bookId);
        importedChapters.push({
          id: chapterId,
          title: chapterTitle,
          pageCount: pageCount || fallbackPages || 1,
          order: index + 1,
          url: saved.url,
          storagePath: saved.storagePath,
          fileName: originalName,
          size: saved.size,
          uploadedAt: Date.now()
        });
      }

      const nextCategories = categories.slice();
      if (!nextCategories.includes(category)) nextCategories.push(category);
      categories = nextCategories;
      const nextBook = {
        id: bookId,
        title: title,
        author: isFirstBook ? FIRST_BOOK_AUTHOR : 'Author not listed',
        category: category,
        description: isFirstBook ? 'The preface and introduction are included in Chapter 1.' : '',
        chapters: importedChapters,
        updatedAt: Date.now()
      };
      books = books.filter(function(book) { return book.id !== bookId; }).concat([nextBook]);
      await saveLibraryConfig();
      selectedBookId = bookId;
      shuffledPick = null;
      if (status) status.textContent = 'Published ' + importedChapters.length + ' chapters. They are now available to the team.';
      if (titleInput) titleInput.value = isFirstBook ? FIRST_BOOK_TITLE : '';
      if (fileInput) fileInput.value = '';
      renderBookLibrary();
      ctx.showToast('Book added to the shared Library.', '📚');
    } catch (error) {
      console.error('Book ZIP import failed:', error);
      if (status) status.textContent = error && error.message ? error.message : 'Upload failed. Please try again.';
      ctx.showToast('Could not publish the book. Check the ZIP and storage access.', '⚠️');
    } finally {
      if (button) button.disabled = false;
    }
  }

  function readTodayBook() {
    const item = getDailyPick();
    if (item) openBookChapter(item.book.id, item.chapter.id);
  }

  function shuffleBookChapter() {
    const items = allChapters();
    if (!items.length) return;
    const current = getDailyPick();
    const choices = items.filter(function(item) {
      return !current || item.book.id !== current.book.id || item.chapter.id !== current.chapter.id;
    });
    const pick = choices.length ? choices[Math.floor(Math.random() * choices.length)] : items[0];
    shuffledPick = { bookId: pick.book.id, chapterId: pick.chapter.id };
    renderBookLibrary();
    ctx.showToast('A new chapter has been selected.', '🎲');
  }

  function getReaderProgress(chapter) {
    const saved = chapterProgress(chapter);
    return {
      creditedPages: Array.isArray(saved.creditedPages) ? saved.creditedPages.slice() : [],
      readSecondsByPage: saved.readSecondsByPage && typeof saved.readSecondsByPage === 'object' ? Object.assign({}, saved.readSecondsByPage) : {},
      currentPage: Math.max(1, Number(saved.currentPage || 1)),
      totalSeconds: Number(saved.totalSeconds || 0)
    };
  }

  async function persistReaderProgress(cloud) {
    if (!reader) return;
    const chapter = reader.chapter;
    const key = progressKey(chapter);
    const old = chapterProgress(chapter);
    const updated = Object.assign({}, old, {
      bookId: reader.book.id,
      chapterId: chapter.id,
      title: chapter.title,
      currentPage: reader.page,
      pageCount: reader.pageCount,
      totalSeconds: reader.totalSeconds,
      readSecondsByPage: Object.assign({}, reader.readSecondsByPage),
      creditedPages: reader.creditedPages.slice(),
      finished: reader.pageCount > 0 && reader.creditedPages.length >= reader.pageCount,
      updatedAt: Date.now()
    });
    ctx.state.profile.tvWatchProgress = Object.assign({}, ctx.state.profile.tvWatchProgress || {}, { [key]: updated });
    if (ctx.saveLocalProfileCache) ctx.saveLocalProfileCache();
    if (cloud && ctx.db && ctx.state.user) {
      try {
        const ref = ctx.doc(ctx.db, 'artifacts', ctx.appId, 'public', 'data', 'eagle_users', ctx.state.user.uid);
        await ctx.setDoc(ref, { tvWatchProgress: ctx.state.profile.tvWatchProgress }, { merge: true });
      } catch (error) {
        console.warn('Book reading progress could not sync:', error);
      }
    }
    renderReaderProgress();
  }

  function renderReaderProgress() {
    if (!reader) return;
    const label = document.getElementById('book-reader-page-label');
    const time = document.getElementById('book-reader-time');
    const xp = document.getElementById('book-reader-xp');
    const prev = document.getElementById('book-reader-prev');
    const next = document.getElementById('book-reader-next');
    if (label) label.textContent = 'Page ' + reader.page + ' of ' + reader.pageCount;
    const pageInput = document.getElementById('book-reader-page-input');
    if (pageInput && pageInput.value !== String(reader.page)) pageInput.value = String(reader.page);
    if (time) {
      const left = Math.max(0, READING_SECONDS_PER_PAGE - Math.min(READING_SECONDS_PER_PAGE, reader.pageSeconds));
      time.textContent = 'Active reading on this page: ' + formatTime(reader.pageSeconds) + (left ? ' · ' + left + 's to earn this page XP' : ' · Page XP earned');
    }
    if (xp) xp.textContent = reader.creditedPages.length + ' / ' + reader.pageCount + ' pages · ' + reader.creditedPages.length + ' XP';
    const zoomLabel = document.getElementById('book-reader-zoom-label');
    if (zoomLabel) zoomLabel.textContent = Math.round((reader.zoom || 1) * 100) + '%';
    const fullscreenButton = document.getElementById('book-reader-fullscreen');
    const readerShell = document.querySelector('#modal-book-reader .book-reader-shell');
    const fullscreenActive = !!document.fullscreenElement || !!(readerShell && readerShell.classList.contains('reader-fullscreen'));
    if (fullscreenButton) {
      fullscreenButton.textContent = fullscreenActive ? '⤢' : '⛶';
      fullscreenButton.title = fullscreenActive ? 'Exit full screen' : 'Full screen';
      fullscreenButton.setAttribute('aria-label', fullscreenButton.title);
    }
    if (prev) prev.disabled = reader.page <= 1;
    if (next) next.disabled = reader.page >= reader.pageCount;
  }

  async function awardCurrentPageXP() {
    if (!reader || reader.pageSeconds < READING_SECONDS_PER_PAGE) return;
    const page = reader.page;
    if (reader.creditedPages.includes(page) || reader.awardingPages.has(page)) return;
    reader.awardingPages.add(page);
    reader.creditedPages.push(page);
    reader.readSecondsByPage[String(page)] = Math.max(Number(reader.readSecondsByPage[String(page)] || 0), reader.pageSeconds);
    ctx.ensureTodayMissionState();
    const profile = ctx.state.profile;
    profile.todayXP = Number(profile.todayXP || 0) + 1;
    profile.totalXP = Number(profile.totalXP || 0) + 1;
    const today = ctx.getTodayKey();
    const weekly = Object.assign({}, profile.weeklyXPByDate || {});
    weekly[today] = Number(weekly[today] || 0) + 1;
    const keptKeys = Object.keys(weekly).sort().slice(-35);
    profile.weeklyXPByDate = {};
    keptKeys.forEach(function(key) { profile.weeklyXPByDate[key] = weekly[key]; });
    await persistReaderProgress(false);
    if (ctx.saveLocalProfileCache) ctx.saveLocalProfileCache();
    try {
      if (ctx.syncUserProfile) await ctx.syncUserProfile();
    } catch (error) {
      console.warn('Book XP sync will retry with the next profile save:', error);
    }
    if (ctx.renderAll) ctx.renderAll();
    ctx.showToast('+1 XP · You read page ' + page, '📖');
    reader.awardingPages.delete(page);
    renderBookLibrary();
    renderReaderProgress();
  }

  function startReaderTimer() {
    if (!reader) return;
    if (reader.timer) clearInterval(reader.timer);
    reader.timer = setInterval(async function() {
      if (!reader) return;
      const modal = document.getElementById('modal-book-reader');
      if (!modal || modal.classList.contains('hidden') || document.visibilityState === 'hidden') return;
      reader.pageSeconds += 1;
      reader.totalSeconds += 1;
      reader.readSecondsByPage[String(reader.page)] = Math.max(Number(reader.readSecondsByPage[String(reader.page)] || 0), reader.pageSeconds);
      renderReaderProgress();
      if (reader.pageSeconds >= READING_SECONDS_PER_PAGE) await awardCurrentPageXP();
      if (reader && reader.totalSeconds % 5 === 0) await persistReaderProgress(true);
    }, 1000);
  }

  function getPreferredReaderMode() {
    try {
      return localStorage.getItem('rn-book-reader-mode') === 'scroll' ? 'scroll' : 'page';
    } catch (_) {
      return 'page';
    }
  }

  function updateReaderModeControls() {
    const pageButton = document.getElementById('book-reader-mode-page');
    const scrollButton = document.getElementById('book-reader-mode-scroll');
    const pageMode = !!reader && reader.mode !== 'scroll';
    if (pageButton) {
      pageButton.classList.toggle('is-active', pageMode);
      pageButton.setAttribute('aria-pressed', pageMode ? 'true' : 'false');
    }
    if (scrollButton) {
      scrollButton.classList.toggle('is-active', !!reader && reader.mode === 'scroll');
      scrollButton.setAttribute('aria-pressed', reader && reader.mode === 'scroll' ? 'true' : 'false');
    }
  }

  function cancelReaderRenderTasks() {
    if (!reader) return;
    try { if (reader.renderTask && reader.renderTask.cancel) reader.renderTask.cancel(); } catch (_) {}
    if (reader.renderTasks && reader.renderTasks.forEach) {
      reader.renderTasks.forEach(function(task) {
        try { if (task && task.cancel) task.cancel(); } catch (_) {}
      });
      reader.renderTasks.clear();
    }
    reader.renderTask = null;
  }

  async function renderPdfPageToCanvas(pageNumber, canvas, sizingElement, mode) {
    const activeReader = reader;
    if (!activeReader || !activeReader.pdf || !canvas) return;
    const page = await activeReader.pdf.getPage(pageNumber);
    if (reader !== activeReader) return;
    const baseViewport = page.getViewport({ scale: 1 });
    const available = Math.max(260, (sizingElement.clientWidth || sizingElement.parentElement.clientWidth || 320) - 28);
    const fitScale = Math.min(2.1, available / baseViewport.width);
    const scale = fitScale * Math.max(0.65, Math.min(2.6, Number(activeReader.zoom || 1)));
    const viewport = page.getViewport({ scale: scale });
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.ceil(viewport.width * ratio);
    canvas.height = Math.ceil(viewport.height * ratio);
    canvas.style.width = Math.ceil(viewport.width) + 'px';
    canvas.style.height = Math.ceil(viewport.height) + 'px';
    const context = canvas.getContext('2d', { alpha: false });
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const task = page.render({ canvasContext: context, viewport: viewport });
    if (mode === 'scroll') activeReader.renderTasks.set(pageNumber, task);
    else activeReader.renderTask = task;
    await task.promise;
    if (mode === 'scroll') activeReader.renderTasks.delete(pageNumber);
    if (reader === activeReader) renderReaderProgress();
  }

  function activateReaderPage(pageNumber) {
    if (!reader || !Number.isFinite(Number(pageNumber))) return;
    const nextPage = Math.min(reader.pageCount, Math.max(1, Number(pageNumber)));
    if (reader.page === nextPage) return;
    reader.page = nextPage;
    reader.pageSeconds = Number(reader.readSecondsByPage[String(nextPage)] || 0);
    renderReaderProgress();
  }

  async function renderReaderScrollPages() {
    if (!reader || !reader.pdf) return;
    const activeReader = reader;
    const wrap = document.getElementById('book-reader-canvas-wrap');
    const status = document.getElementById('book-reader-status');
    if (!wrap) return;
    if (activeReader.pageObserver) {
      activeReader.pageObserver.disconnect();
      activeReader.pageObserver = null;
    }
    cancelReaderRenderTasks();
    if (status) status.textContent = 'Preparing continuous reading…';
    wrap.classList.add('reader-scroll-mode');
    const pages = Array.from({ length: activeReader.pageCount }, function(_, index) {
      const pageNumber = index + 1;
      return '<section class="book-reader-page" id="book-reader-page-' + pageNumber + '" data-reader-page="' + pageNumber + '" aria-label="Page ' + pageNumber + '">' +
        '<div class="book-reader-page-label">PAGE ' + pageNumber + '</div></section>';
    }).join('');
    wrap.innerHTML = '<div id="book-reader-pages">' + pages + '</div>';
    activeReader.renderedPages = new Set();
    activeReader.renderTasks = new Map();
    const pageNodes = Array.from(wrap.querySelectorAll('[data-reader-page]'));
    const ratios = new Map();

    const renderVisiblePage = function(node) {
      if (!reader || reader !== activeReader || activeReader.renderedPages.has(Number(node.dataset.readerPage))) return;
      const pageNumber = Number(node.dataset.readerPage);
      activeReader.renderedPages.add(pageNumber);
      const canvas = document.createElement('canvas');
      canvas.className = 'book-reader-page-canvas';
      node.appendChild(canvas);
      renderPdfPageToCanvas(pageNumber, canvas, node, 'scroll').catch(function(error) {
        if (error && error.name === 'RenderingCancelledException') return;
        console.error('Could not render book page ' + pageNumber + ':', error);
        const message = document.createElement('div');
        message.className = 'book-reader-page-error';
        message.textContent = 'This page could not be displayed.';
        node.appendChild(message);
      });
    };

    if ('IntersectionObserver' in window) {
      activeReader.pageObserver = new IntersectionObserver(function(entries) {
        if (!reader || reader !== activeReader || activeReader.mode !== 'scroll') return;
        entries.forEach(function(entry) {
          const pageNumber = Number(entry.target.dataset.readerPage);
          ratios.set(pageNumber, entry.isIntersecting ? entry.intersectionRatio : 0);
          if (entry.isIntersecting) renderVisiblePage(entry.target);
        });
        const visible = Array.from(ratios.entries()).filter(function(item) { return item[1] > 0; })
          .sort(function(a, b) { return b[1] - a[1]; });
        if (visible.length) activateReaderPage(visible[0][0]);
      }, { root: wrap, rootMargin: '280px 0px', threshold: [0.12, 0.3, 0.5, 0.7, 0.9] });
      pageNodes.forEach(function(node) { activeReader.pageObserver.observe(node); });
    } else {
      pageNodes.forEach(renderVisiblePage);
    }

    if (status) status.textContent = '';
    requestAnimationFrame(function() {
      if (!reader || reader !== activeReader) return;
      const target = document.getElementById('book-reader-page-' + activeReader.page);
      if (target) {
        const targetTop = target.getBoundingClientRect().top;
        const wrapTop = wrap.getBoundingClientRect().top;
        wrap.scrollTop = Math.max(0, wrap.scrollTop + targetTop - wrapTop);
        renderVisiblePage(target);
      }
    });
    updateReaderModeControls();
    renderReaderProgress();
  }

  async function renderReaderPage() {
    if (!reader || !reader.pdf) return;
    if (reader.mode === 'scroll') {
      await renderReaderScrollPages();
      return;
    }
    const wrap = document.getElementById('book-reader-canvas-wrap');
    const status = document.getElementById('book-reader-status');
    if (!wrap) return;
    if (reader.pageObserver) {
      reader.pageObserver.disconnect();
      reader.pageObserver = null;
    }
    cancelReaderRenderTasks();
    if (status) status.textContent = 'Rendering page…';
    wrap.classList.remove('reader-scroll-mode');
    wrap.innerHTML = '<canvas id="book-reader-canvas"></canvas>';
    const canvas = document.getElementById('book-reader-canvas');
    try {
      await renderPdfPageToCanvas(reader.page, canvas, wrap, 'page');
      if (status) status.textContent = '';
      wrap.scrollTop = 0;
      wrap.scrollLeft = 0;
      updateReaderModeControls();
      renderReaderProgress();
    } catch (error) {
      if (error && error.name === 'RenderingCancelledException') return;
      console.error('Could not render book page:', error);
      if (status) status.textContent = 'This page could not be rendered. Close the reader and try again.';
    }
  }

  function ensureReaderGestureHandlers() {
    const wrap = document.getElementById('book-reader-canvas-wrap');
    const modal = document.getElementById('modal-book-reader');
    if (wrap && !wrap.dataset.gesturesReady) {
      let startX = 0;
      let startY = 0;
      wrap.addEventListener('touchstart', function(event) {
        if (!event.touches || !event.touches.length) return;
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
      }, { passive: true });
      wrap.addEventListener('touchend', function(event) {
        if (!reader || reader.mode === 'scroll' || !event.changedTouches || !event.changedTouches.length) return;
        const dx = event.changedTouches[0].clientX - startX;
        const dy = event.changedTouches[0].clientY - startY;
        if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
        if (dx < 0) window.bookReaderNextPage();
        else window.bookReaderPrevPage();
      }, { passive: true });
      wrap.dataset.gesturesReady = 'true';
    }
    if (modal && !modal.dataset.keyboardReady) {
      modal.addEventListener('keydown', function(event) {
        if (!reader || modal.classList.contains('hidden')) return;
        if (event.target && /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
        if (event.key === 'ArrowRight') { event.preventDefault(); window.bookReaderNextPage(); }
        if (event.key === 'ArrowLeft') { event.preventDefault(); window.bookReaderPrevPage(); }
      });
      modal.dataset.keyboardReady = 'true';
    }
  }

  async function startBookReader(bookId, chapterId) {
    const book = books.find(function(item) { return item.id === bookId; });
    const chapter = book && (
      (book.chapters || []).find(function(item) { return item.id === chapterId; }) ||
      (book.frontMatter || []).find(function(item) { return item.id === chapterId; })
    );
    if (!book || !chapter) return;
    const pdfUrl = isFirstBookRecord(book)
      ? (chapter.id && /^ch\d{2}$/.test(chapter.id) ? firstBookChapterUrl(chapter) : chapter.url)
      : chapter.url;
    if (!pdfUrl) {
      ctx.showToast('This reading PDF is not available yet.', '📚');
      return;
    }
    if (!window.pdfjsLib) {
      ctx.showToast('The PDF reader is still loading. Refresh and try again.', '⚠️');
      return;
    }
    const modal = document.getElementById('modal-book-reader');
    if (!modal) return;
    const status = document.getElementById('book-reader-status');
    if (reader && reader.timer) clearInterval(reader.timer);
    const saved = getReaderProgress(chapter);
    reader = {
      book: book,
      chapter: chapter,
      pdf: null,
      page: saved.currentPage,
      pageCount: Number(chapter.pageCount || chapter.expectedPages || 0),
      pageSeconds: Number(saved.readSecondsByPage[String(saved.currentPage)] || 0),
      readSecondsByPage: saved.readSecondsByPage,
      totalSeconds: saved.totalSeconds,
      zoom: 1,
      mode: getPreferredReaderMode(),
      creditedPages: saved.creditedPages,
      awardingPages: new Set(),
      timer: null,
      renderTask: null,
      renderTasks: new Map(),
      renderedPages: new Set(),
      pageObserver: null
    };
    document.getElementById('book-reader-title').textContent = chapter.title;
    document.getElementById('book-reader-book-title').textContent = book.title;
    if (status) status.textContent = 'Opening chapter…';
    const initialCanvas = document.getElementById('book-reader-canvas');
    if (initialCanvas) initialCanvas.width = 1;
    ensureReaderGestureHandlers();
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    try {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const loading = window.pdfjsLib.getDocument({ url: pdfUrl });
      reader.pdf = await loading.promise;
      reader.pageCount = reader.pdf.numPages;
      reader.page = Math.min(Math.max(1, reader.page), reader.pageCount);
      reader.pageSeconds = Number(reader.readSecondsByPage[String(reader.page)] || 0);
      await renderReaderPage();
      await persistReaderProgress(true);
      startReaderTimer();
    } catch (error) {
      console.error('Could not open chapter PDF:', error);
      const status = document.getElementById('book-reader-status');
      if (status) status.textContent = 'Could not open this PDF. Check the connection and try again.';
    }
  }

  async function setReaderMode(mode) {
    if (!reader || !reader.pdf) return;
    const nextMode = mode === 'scroll' ? 'scroll' : 'page';
    if (reader.mode === nextMode) return;
    reader.mode = nextMode;
    try { localStorage.setItem('rn-book-reader-mode', nextMode); } catch (_) {}
    await renderReaderPage();
    updateReaderModeControls();
  }

  async function setReaderZoom(value) {
    if (!reader || !reader.pdf) return;
    const next = Math.max(0.65, Math.min(2.6, Number(value) || 1));
    if (Math.abs(next - Number(reader.zoom || 1)) < 0.001) return;
    reader.zoom = next;
    await renderReaderPage();
    const label = document.getElementById('book-reader-zoom-label');
    if (label) label.textContent = Math.round(next * 100) + '%';
  }

  async function changeReaderZoom(delta) {
    if (!reader) return;
    await setReaderZoom(Math.round(((reader.zoom || 1) + Number(delta || 0)) * 100) / 100);
  }

  async function toggleReaderFullscreen() {
    const shell = document.querySelector('#modal-book-reader .book-reader-shell');
    if (!shell) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (shell.requestFullscreen) {
        await shell.requestFullscreen();
      } else {
        shell.classList.toggle('reader-fullscreen');
      }
    } catch (error) {
      console.warn('Fullscreen mode is not available in this browser:', error);
      shell.classList.toggle('reader-fullscreen');
    }
    const button = document.getElementById('book-reader-fullscreen');
    if (button) {
      const active = !!document.fullscreenElement || shell.classList.contains('reader-fullscreen');
      button.textContent = active ? '⤢' : '⛶';
      button.title = active ? 'Exit full screen' : 'Full screen';
      button.setAttribute('aria-label', button.title);
    }
  }

  document.addEventListener('fullscreenchange', function() {
    const button = document.getElementById('book-reader-fullscreen');
    if (button) {
      button.textContent = document.fullscreenElement ? '⤢' : '⛶';
      button.title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
      button.setAttribute('aria-label', button.title);
    }
  });

  async function setReaderPage(page) {
    if (!reader || !reader.pdf) return;
    await persistReaderProgress(true);
    reader.page = Math.min(reader.pageCount, Math.max(1, Number(page) || 1));
    reader.pageSeconds = Number(reader.readSecondsByPage[String(reader.page)] || 0);
    if (reader.mode === 'scroll') {
      const target = document.getElementById('book-reader-page-' + reader.page);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      renderReaderProgress();
    } else {
      await renderReaderPage();
    }
    await persistReaderProgress(false);
  }

  async function closeBookReader() {
    if (!reader) return;
    if (reader.timer) clearInterval(reader.timer);
    await persistReaderProgress(true);
    if (reader.pageObserver) {
      try { reader.pageObserver.disconnect(); } catch (_) {}
    }
    cancelReaderRenderTasks();
    try { if (reader.pdf) reader.pdf.destroy(); } catch (_) {}
    reader = null;
    const shell = document.querySelector('#modal-book-reader .book-reader-shell');
    if (document.fullscreenElement && shell) {
      try { await document.exitFullscreen(); } catch (_) {}
    }
    shell?.classList.remove('reader-fullscreen');
    const modal = document.getElementById('modal-book-reader');
    if (modal) {
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
    }
    renderBookLibrary();
  }

  window.setBookCategory = setBookCategory;
  window.openBookDetails = openBookDetails;
  window.backToBookShelf = backToBookShelf;
  window.readTodayBook = readTodayBook;
  window.shuffleBookChapter = shuffleBookChapter;
  window.addBookCategory = addBookCategory;
  window.importBookZip = importBookZip;
  window.openBookChapter = startBookReader;
  window.closeBookReader = closeBookReader;
  window.bookReaderPrevPage = function() { if (reader) setReaderPage(reader.page - 1); };
  window.bookReaderNextPage = function() { if (reader) setReaderPage(reader.page + 1); };
  window.bookReaderGoToPage = function(value) { if (reader) setReaderPage(value); };
  window.bookReaderSetMode = function(mode) { if (reader) setReaderMode(mode); };
  window.bookReaderZoomIn = function() { changeReaderZoom(0.2); };
  window.bookReaderZoomOut = function() { changeReaderZoom(-0.2); };
  window.bookReaderZoomFit = function() { setReaderZoom(1); };
  window.bookReaderToggleFullscreen = toggleReaderFullscreen;

  function attach() {
    if (!ctx.db || !ctx.state.user || unsubscribe) return;
    const ref = ctx.doc(ctx.db, 'artifacts', ctx.appId, 'public', 'data', 'eagle_config', 'book_library');
    unsubscribe = ctx.onSnapshot(ref, function(snap) {
      if (snap.exists()) {
        const config = snap.data() || {};
        if (Array.isArray(config.categories) && config.categories.length) categories = config.categories;
        if (Array.isArray(config.books)) {
          const bundledFirstBook = DEFAULT_BOOKS.find(function(item) { return item.id === FIRST_BOOK_ID; });
          books = config.books.map(function(book) {
            if (!isFirstBookRecord(book) || !bundledFirstBook) return book;
            const savedChapters = Array.isArray(book.chapters) ? book.chapters : [];
            const normalizedChapters = bundledFirstBook.chapters.map(function(fallbackChapter, index) {
              const savedChapter = savedChapters.find(function(item) { return item.id === fallbackChapter.id; }) || savedChapters[index] || {};
              return Object.assign({}, savedChapter, fallbackChapter, {
                id: fallbackChapter.id,
                title: fallbackChapter.title,
                pageCount: fallbackChapter.pageCount,
                url: firstBookChapterUrl(fallbackChapter)
              });
            });
            return Object.assign({}, bundledFirstBook, book, {
              id: FIRST_BOOK_ID,
              frontMatter: bundledFirstBook.frontMatter,
              chapters: normalizedChapters
            });
          });
          if (!books.some(function(book) { return isFirstBookRecord(book); }) && bundledFirstBook) books.unshift(bundledFirstBook);
        }
      }
      renderBookLibrary();
    }, function(error) {
      console.error('Book Library listener error:', error);
      renderBookLibrary();
    });
  }

  function onTabOpened() {
    renderBookLibrary();
  }

  return {
    attach: attach,
    render: renderBookLibrary,
    onTabOpened: onTabOpened
  };
}
