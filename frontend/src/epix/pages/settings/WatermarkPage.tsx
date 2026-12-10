import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const WatermarkPage: React.FC = () => (
  <EpixPage title="Watermark Settings" subtitle="Protect your photos with branded watermarks">
    <EpixPlaceholder feature="Watermark Settings" />
  </EpixPage>
);

export default WatermarkPage;
