import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const SMSCreditsPage: React.FC = () => (
  <EpixPage title="SMS Credits" subtitle="Manage your SMS credit balance and purchases">
    <EpixPlaceholder feature="SMS Credits" />
  </EpixPage>
);

export default SMSCreditsPage;
