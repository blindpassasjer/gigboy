import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { useEffect, useState } from 'react';
import { getHelpArticles, loadHelpArticles, resolveHelpImage, type HelpArticle } from '../help/articles';
import Markdown from '../help/markdown';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import NotFoundPage from './NotFoundPage';
import { useTranslation } from 'react-i18next';

/** The guide in the interface language; `undefined` for the moment its translation is loading. */
function useHelpArticles(): HelpArticle[] | undefined {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const articles = getHelpArticles(language);
  const [, setLoaded] = useState(0);
  useEffect(() => {
    if (articles) return;
    let active = true;
    void loadHelpArticles(language).then(() => {
      if (active) setLoaded((count) => count + 1);
    });
    return () => {
      active = false;
    };
  }, [articles, language]);
  return articles;
}

function HelpIndex() {
  const { t } = useTranslation();
  const helpArticles = useHelpArticles();
  useDocumentTitle(t('layout.userGuide'));
  if (!helpArticles) return <div className="help-page" />;
  return (
    <div className="help-page">
      <header className="help-hero">
        <BrandLogo size={44} />
        <div>
          <h1>{t('layout.userGuide')}</h1>
          <p>{t('help.intro')}</p>
        </div>
      </header>
      <div className="help-index">
        {helpArticles.map((article, index) => (
          <Link key={article.slug} to={`/help/${article.slug}`} className="help-index-card">
            <span className="help-index-number">{index + 1}</span>
            <span className="help-index-title">{article.title}</span>
            <span className="help-index-summary">{article.summary}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function HelpArticleView({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const loadedArticles = useHelpArticles();
  const helpArticles = loadedArticles ?? [];
  const index = helpArticles.findIndex((article) => article.slug === slug);
  const article = helpArticles[index];
  useDocumentTitle(article ? t('help.articleDocTitle', { title: article.title }) : null);
  if (!loadedArticles) return <div className="help-page help-page--article" />;
  if (!article) return <NotFoundPage />;
  const previous = helpArticles[index - 1];
  const next = helpArticles[index + 1];

  return (
    <div className="help-page help-page--article">
      <nav className="help-nav" aria-label={t('layout.userGuide')}>
        <Link to="/help" className="help-nav-home">{t('layout.userGuide')}</Link>
        <ol>
          {helpArticles.map((entry) => (
            <li key={entry.slug}>
              <Link
                to={`/help/${entry.slug}`}
                aria-current={entry.slug === slug ? 'page' : undefined}
                className={entry.slug === slug ? 'is-active' : undefined}
              >
                {entry.title}
              </Link>
              {entry.slug === slug && entry.headings.length > 0 && (
                <ul>
                  {entry.headings.map((heading) => (
                    <li key={heading.id}><a href={`#${heading.id}`}>{heading.text}</a></li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <article className="help-article">
        <h1>{article.title}</h1>
        {article.summary && <p className="help-article-summary">{article.summary}</p>}
        <Markdown markdown={article.body} resolveImage={resolveHelpImage} />
        <footer className="help-pager">
          {previous ? (
            <Link to={`/help/${previous.slug}`} className="help-pager-link">
              <ArrowLeft size={16} aria-hidden="true" />
              <span><small>{t('concert.previous')}</small>{previous.title}</span>
            </Link>
          ) : <span />}
          {next ? (
            <Link to={`/help/${next.slug}`} className="help-pager-link help-pager-link--next">
              <span><small>{t('concert.next')}</small>{next.title}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ) : <span />}
        </footer>
      </article>
    </div>
  );
}

export default function HelpPage() {
  const { slug } = useParams();
  return slug ? <HelpArticleView slug={slug} /> : <HelpIndex />;
}
