/**
 * algorithm.js - page controller for Algorithm Studio.
 *
 * It loads the feed (with the raw ranking signals) and the saved weights from
 * SQLite, then hands both to the React component in react/AlgorithmStudio.jsx.
 * The component recalculates the ranking live with js/ranking-core.js.
 */
document.addEventListener('DOMContentLoaded', async () => {
  let session;
  try {
    session = await AuthKit.requireSession();
  } catch (_) {
    return;
  }

  UI.shell({
    active: 'studio',
    title: 'Algorithm Studio',
    subtitle: 'Tune recency, engagement and affinity',
    user: session.user,
    weights: session.weights
  });

  const root = document.getElementById('studio-root');

  if (!window.AlgorithmStudio || typeof window.AlgorithmStudio.mount !== 'function') {
    root.innerHTML = UI.emptyState(
      'alert',
      'The React bundle is missing',
      'Run "npm run build" in the project folder to create js/algorithm-studio.bundle.js.'
    );
    return;
  }

  let feed;
  try {
    feed = await API.get('/api/feed?sort=recommended');
  } catch (error) {
    root.innerHTML = UI.emptyState('alert', 'Could not load the posts', AuthKit.friendly(error));
    UI.toast(AuthKit.friendly(error), 'error');
    return;
  }

  /** Persist the three weights in SQLite (called by the React component). */
  const saveWeights = async (weights) => {
    const result = await API.put('/api/algorithm-settings', { weights });

    // Keep the sidebar summary in sync without re-rendering the whole shell.
    const lines = document.querySelectorAll('.sidebar-note .weight-line b');
    if (lines.length === 3) {
      lines[0].textContent = Math.round(result.weights.recency) + '%';
      lines[1].textContent = Math.round(result.weights.engagement) + '%';
      lines[2].textContent = Math.round(result.weights.affinity) + '%';
    }
    return result;
  };

  window.AlgorithmStudio.mount(root, {
    posts: feed.posts,
    initialWeights: feed.weights,
    onSaveWeights: saveWeights
  });
});
