(() => {
  const originalAccountView = renderAccount;
  renderAccount = function () {
    if (!cloudReady() || !state.session) return originalAccountView();
    const apple = nativeIos();
    const provider = state.subscription?.provider;
    let billing = '';
    if (state.isSubscriber) {
      if (provider === 'apple') billing = '<a class="button button-primary" href="https://apps.apple.com/account/subscriptions/" target="_blank" rel="noopener noreferrer">Manage in Apple subscriptions</a>';
      else if (apple) billing = '<span class="mark-note">Manage your web subscription from your account on the website.</span>';
      else billing = '<button class="button button-primary" data-action="billing-portal">Manage subscription</button>';
    } else if (apple) {
      billing = '<button class="button button-primary" data-action="apple-purchase">Subscribe with Apple</button>';
    } else {
      billing = '<button class="button button-primary" data-action="subscribe">Subscribe · £2/month</button>';
    }
    const restore = apple ? '<button class="button button-plain" data-action="apple-restore">Restore Apple purchases</button>' : '';
    const expiry = state.subscription?.current_period_end
      ? '<p>Current billing period ends ' + escapeHtml(new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(new Date(state.subscription.current_period_end))) + '.</p>' : '';
    return '<div class="page-heading"><div><div class="eyebrow">ACCOUNT AND MEMBERSHIP</div><h1>Your plan</h1><p class="page-subtitle">Your email · ' + escapeHtml(state.session.user?.email || 'Signed in') + '</p></div></div>' +
      '<div class="account-layout"><section class="account-card"><h2>Syllivio Plus</h2><span class="account-status">' + (state.isSubscriber ? '● Active subscription' : '○ Free plan') + '</span>' +
      '<p>Free access includes 30 cards per subject. Plus unlocks the full library, exam practice, AI marking and up to three generated decks each day.</p>' +
      '<p>' + (apple ? 'The App Store displays the local monthly price before you confirm. Set the UK price to £2 with no introductory offer.' : '£2 per month, renewing until cancelled. No trial.') + '</p>' + expiry +
      '<div class="account-actions">' + billing + restore + '<button class="button button-plain" data-action="refresh-account">Refresh plan</button><button class="button button-plain" data-action="sign-out">Sign out</button></div></section>' +
      '<aside class="account-card"><h3>Account and privacy</h3><p>AI marking sends your answer to the AI provider for feedback. Syllivio does not save that answer. Generated decks are stored with your account.</p>' +
      '<p><a href="privacy.html">Privacy information</a> · <a href="terms.html">Subscription terms</a></p><p>Deleting your account removes your saved requests. Apple subscriptions continue until you cancel them in Apple settings.</p>' +
      '<button class="button button-plain" data-action="delete-account">Delete account</button></aside></div>';
  };

  const goToRequests = () => {
    state.view = 'requests';
    state.subject = null;
    state.query = '';
    render();
  };

  async function handleAccount(form, mode) {
    if (!cloudReady()) return;
    const email = form.querySelector('#account-email').value.trim();
    const password = form.querySelector('#account-password').value;
    const message = form.querySelector('#account-message');
    const buttons = [...form.querySelectorAll('button')];
    buttons.forEach(button => button.disabled = true);
    try {
      const result = await authRequest(mode === 'signup' ? 'signup' : 'token?grant_type=password', { email, password });
      const session = result.session || (result.access_token ? result : null);
      if (!session?.access_token) {
        message.textContent = 'Check your email to confirm your account, then sign in.';
        form.querySelector('#account-password').value = '';
        return;
      }
      state.session = { ...session, expires_at: session.expires_at || Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600) };
      saveSession();
      await loadCloudAccount();
      render();
      toast('Signed in.');
    } catch (error) {
      message.textContent = error.message || 'Sign in could not be completed.';
    } finally {
      buttons.forEach(button => button.disabled = false);
    }
  }

  async function signOut() {
    if (nativeIos() && window.RecallNativeBilling) {
      try { await window.RecallNativeBilling.signOut(); } catch {}
    }
    const token = state.session?.access_token;
    if (token && cloudReady()) {
      try {
        await fetch(cloudConfig.supabaseUrl + '/auth/v1/logout', {
          method: 'POST',
          headers: { apikey: cloudConfig.anonKey, Authorization: 'Bearer ' + token }
        });
      } catch {}
    }
    state.session = null;
    state.subscription = null;
    state.isSubscriber = false;
    state.premiumCards = [];
    state.cloudRequests = [];
    state.aiMarkResults = {};
    state.examDrafts = {};
    state.examMarked = {};
    state.examIndex = 0;
    state.examFinished = false;
    state.examRevealed = false;
    state.examMarks = state.examPossible = state.examAnswered = 0;
    examQuestions = [];
    saveSession();
    openAccount();
    toast('Signed out.');
  }

  async function openBilling(name) {
    if (!state.session) { openAccount(); return; }
    if (nativeIos()) { toast('Apple in-app purchase setup is required for iPhone billing.'); return; }
    try {
      const result = await cloudFunction(name, { platform: 'web' });
      if (!result.url || !/^https:\/\//.test(result.url)) throw new Error('Billing returned an invalid link.');
      window.location.assign(result.url);
    } catch (error) {
      toast(error.message || 'Billing could not be opened.');
    }
  }

  async function markAnswer() {
    if (!requireSubscriber('AI marking') || state.aiMarking) return;
    const question = filteredExamQuestions()[state.examIndex];
    const answer = question && (state.examDrafts[question.id] || '').trim();
    if (!question || !answer) { toast('Write an answer first.'); return; }
    state.aiMarking = true;
    render();
    try {
      state.aiMarkResults[question.id] = await cloudFunction('mark-answer', { questionId: question.id, answer });
    } catch (error) {
      toast(error.message || 'AI marking could not finish.');
    } finally {
      state.aiMarking = false;
      render();
    }
  }

  async function applePurchase(restore) {
    if (!nativeIos() || !state.session?.user?.id) return;
    if (!window.RecallNativeBilling || !cloudConfig.revenueCatAppleKey) {
      toast('Apple billing has not been configured yet.');
      return;
    }
    try {
      if (restore) await window.RecallNativeBilling.restore(state.session.user.id);
      else await window.RecallNativeBilling.purchase(state.session.user.id);
      const result = await cloudFunction('sync-apple-subscription', {});
      await loadCloudAccount();
      render();
      toast(result.active ? 'Apple subscription is active.' : 'No active Apple subscription was found.');
    } catch (error) {
      if (!error?.userCancelled) toast(error.message || 'Apple billing could not finish.');
    }
  }

  async function deleteAccount() {
    const message = 'Delete your account and local Syllivio progress permanently? Web billing will be cancelled. Apple billing continues until you cancel it in Apple subscriptions.';
    if (!window.confirm(message)) return;
    try {
      await cloudFunction('delete-account', { confirm: 'DELETE' });
      try { localStorage.removeItem(key); } catch {}
      await signOut();
      window.location.reload();
    } catch (error) {
      toast(error.message || 'Account deletion could not finish.');
    }
  }

  document.getElementById('account-open').addEventListener('click', openAccount);
  document.addEventListener('submit', event => {
    if (event.target.id !== 'account-form') return;
    event.preventDefault();
    handleAccount(event.target, event.submitter?.value || 'signin');
  });

  document.getElementById('request-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!requireSubscriber('Card requests')) return;
    const form = event.target;
    const button = form.querySelector('button[type="submit"]');
    const input = {
      subject: document.getElementById('request-subject').value,
      topic: document.getElementById('request-topic').value.trim(),
      focus: document.getElementById('request-focus').value,
      count: Number(document.getElementById('request-count').value),
      notes: document.getElementById('request-notes').value.trim(),
      board: state.board
    };
    button.disabled = true;
    button.textContent = 'Generating…';
    try {
      const result = await cloudFunction('generate-cards', input);
      state.cloudRequests.unshift({
        ...result.request,
        subject_id: input.subject,
        exam_board: input.board,
        focus: input.focus,
        generated_cards: result.cards
      });
      closeRequestModal();
      form.reset();
      goToRequests();
      toast('Your draft cards are ready.');
    } catch (error) {
      toast(error.message || 'The card request could not finish.');
    } finally {
      button.disabled = false;
      button.textContent = 'Generate my cards';
    }
  });

  document.addEventListener('click', async event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'sign-out') { await signOut(); return; }
    if (action === 'subscribe') { await openBilling('create-checkout-session'); return; }
    if (action === 'billing-portal') { await openBilling('create-billing-portal'); return; }
    if (action === 'refresh-account') {
      const active = await loadCloudAccount();
      render();
      toast(active ? 'Your subscription is active.' : 'Your plan has been refreshed.');
      return;
    }
    if (action === 'ai-mark') { await markAnswer(); return; }
    if (action === 'apple-purchase') { await applePurchase(false); return; }
    if (action === 'apple-restore') { await applePurchase(true); return; }
    if (action === 'delete-account') { await deleteAccount(); return; }
    const load = event.target.closest('[data-load-request]');
    if (load) {
      const request = state.cloudRequests.find(item => item.id === load.dataset.loadRequest);
      const first = request?.generated_cards?.[0];
      if (first) openSubject(request.subject_id, request.topic, first.id);
      return;
    }
    const remove = event.target.closest('[data-remove-request]');
    if (remove) {
      if (!window.confirm('Remove this generated deck from your account?')) return;
      try {
        await cloudRequest('/rest/v1/card_requests?id=eq.' + encodeURIComponent(remove.dataset.removeRequest), { method: 'DELETE' });
        state.cloudRequests = state.cloudRequests.filter(item => item.id !== remove.dataset.removeRequest);
        render();
        toast('Generated deck removed.');
      } catch (error) {
        toast(error.message || 'The deck could not be removed.');
      }
    }
  });

  async function initialiseAccount() {
    if (!cloudReady()) return;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    if (hash.get('access_token') && hash.get('refresh_token')) {
      const token = hash.get('access_token');
      try {
        const response = await fetch(cloudConfig.supabaseUrl + '/auth/v1/user', {
          headers: { apikey: cloudConfig.anonKey, Authorization: 'Bearer ' + token }
        });
        if (response.ok) {
          state.session = {
            access_token: token,
            refresh_token: hash.get('refresh_token'),
            expires_at: Math.floor(Date.now() / 1000) + Number(hash.get('expires_in') || 3600),
            user: await response.json()
          };
          saveSession();
          window.history.replaceState({}, '', window.location.pathname + window.location.search);
        }
      } catch {}
    }
    if (!state.session) return;
    const billingReturn = new URLSearchParams(window.location.search).get('billing');
    const active = await loadCloudAccount();
    if (billingReturn === 'success') {
      if (active) {
        openAccount();
        toast('Your subscription is active.');
      } else {
        openAccount();
        toast('Payment received. Refresh your plan after the billing update arrives.');
      }
      const url = new URL(window.location.href);
      url.searchParams.delete('billing');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  }
  initialiseAccount();
})();
