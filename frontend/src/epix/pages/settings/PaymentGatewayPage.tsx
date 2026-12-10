import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const PaymentGatewayPage: React.FC = () => (
  <EpixPage title="Payment Gateway" subtitle="Configure M-Pesa payment settings">
    <EpixPlaceholder feature="Payment Gateway Settings" />
  </EpixPage>
);

export default PaymentGatewayPage;
