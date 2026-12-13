/* Avaliações dos alunos, com moderação dos comentários. */
import { useEffect, useState } from 'react';
import { guarded } from '../../shared/util.js';
import { Empty, Head } from './components.jsx';
import { useTerminal } from './context.js';
import { Store } from './store.js';

function RatingCard({ rating, onToggle }) {
  return (
    <article className={`rating-card ${rating.commentHidden ? 'comment-hidden' : ''}`}>
      <div className="rating-card-head">
        <div><b>{rating.productName}</b><small>{rating.studentName} · {new Date(rating.createdAt).toLocaleDateString('pt-PT')}</small></div>
        <span className="rating-stars" aria-label={`${rating.stars} em 5`}>{'★'.repeat(rating.stars) + '☆'.repeat(5 - rating.stars)}</span>
      </div>
      {rating.comment ? <p className="rating-comment">{rating.comment}</p> : <p className="rating-no-comment">Sem comentário</p>}
      {rating.comment && rating.commentHidden && (
        <small className="moderation-note">Comentário ocultado por {rating.commentHiddenBy || 'uma funcionária'}</small>
      )}
      {rating.comment && (
        <button className={`btn ${rating.commentHidden ? 'soft' : 'soft-danger'}`} onClick={() => onToggle(rating)}>
          {rating.commentHidden ? 'Mostrar comentário' : 'Ocultar comentário'}
        </button>
      )}
    </article>
  );
}

export function RatingsView() {
  const { toast, failed } = useTerminal();
  const [ratings, setRatings] = useState(null);

  const load = async () => {
    const result = await Store.loadRatings();
    if (!failed(result)) setRatings(result.ratings);
  };
  useEffect(() => { load(); }, []);

  const toggle = guarded((rating) => `rating-visibility:${rating.id}`, async (rating) => {
    const hidden = !rating.commentHidden;
    if (failed(await Store.setCommentVisibility(rating.id, hidden))) return;
    await load();
    toast(hidden ? 'Comentário ocultado' : 'Comentário visível');
  });

  return (
    <section className="view enter" id="view-ratings">
      <Head icon="star" title="Avaliações" />
      <div className="rating-grid" id="ratings-list">
        {!ratings ? <Empty title="A carregar avaliações" />
          : ratings.length ? ratings.map((rating) => <RatingCard key={rating.id} rating={rating} onToggle={toggle} />)
            : <Empty title="Ainda sem avaliações" />}
      </div>
    </section>
  );
}
