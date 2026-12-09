import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const ReviewsPage: React.FC = () => (
  <EpixPage title="Reviews" subtitle="Client feedback and ratings for your work">
    <EpixPlaceholder feature="Reviews" />
  </EpixPage>
);

export default ReviewsPage;
