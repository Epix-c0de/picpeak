import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const ReceiptPage: React.FC = () => (
  <EpixPage title="Receipt Settings" subtitle="Customize your payment receipts">
    <EpixPlaceholder feature="Receipt Settings" />
  </EpixPage>
);

export default ReceiptPage;
