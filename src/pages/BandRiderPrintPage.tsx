import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { useBands } from '../context/BandsContext';
import RiderSheet from '../components/RiderSheet';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from 'react-i18next';

export default function BandRiderPrintPage() {
  const { t } = useTranslation();
  const { bandId, riderId } = useParams<{ bandId: string; riderId: string }>();
  const { bands, loading, bandInputListsByBandId, refreshBandInputLists } = useBands();
  const band = bands.find((entry) => entry.id === bandId);
  const [loadFailed, setLoadFailed] = useState(false);
  const rider = (bandId ? bandInputListsByBandId[bandId] : undefined)?.find((entry) => entry.id === riderId);

  // Always, not only when nothing is cached: paper can't be corrected afterwards.
  useEffect(() => {
    if (bandId) void refreshBandInputLists(bandId).catch(() => setLoadFailed(true));
  }, [bandId, refreshBandInputLists]);

  // Browsers suggest the title as the PDF's file name.
  useDocumentTitle(rider ? [band?.name, rider.name].filter(Boolean).join(' – ') : t('rider.technicalRider'));

  const back = (
    <Link to={`/bands/${bandId}/riders/${riderId}`} className="back-link"><ArrowLeft size={15} /> {t('setlistPages.back')}</Link>
  );
  const riders = bandId ? bandInputListsByBandId[bandId] : undefined;
  if (!rider && (loading || (band && !riders && !loadFailed))) return <p className="bands-status">{t('common.loading')}</p>;
  if (!rider) return <div className="not-found"><p>{t('bandErrors.technicalRiderNotFound')}</p>{back}</div>;

  return (
    <section className="rider-print">
      <div className="rider-print-toolbar">
        {back}
        <button type="button" className="btn btn--primary" onClick={() => window.print()}>
          <Printer size={14} aria-hidden="true" /> {t('setlistPages.printPdf')}
        </button>
      </div>
      <RiderSheet rider={rider} bandName={band?.name} bandLogo={band?.logo} />
    </section>
  );
}
