import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const USSDPage: React.FC = () => (
  <EpixPage title="USSD Settings" subtitle="Configure USSD short code and API access">
    <EpixPlaceholder feature="USSD Settings" />
  </EpixPage>
);

export default USSDPage;
