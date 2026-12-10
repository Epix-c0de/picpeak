import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const SecurityPage: React.FC = () => (
  <EpixPage title="Account & Security" subtitle="Password, contact info and two-factor authentication">
    <EpixPlaceholder feature="Security Settings" />
  </EpixPage>
);

export default SecurityPage;
