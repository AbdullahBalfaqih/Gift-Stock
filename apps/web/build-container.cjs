const fs = require('fs');
const html = fs.readFileSync('apps/web/figma-container.html', 'utf8');
const cleanHtml = html.replace(/<!--[\s\S]*?-->/g, '').trim();

const fileContent = `'use client';
import React, { useEffect } from 'react';
import { shortAddr } from '@/lib/api';

const rawHtml = ${JSON.stringify(cleanHtml)};

export default function FigmaBentoContainer({ address, onDisconnect }: { address?: string | null; onDisconnect?: () => void }) {
  useEffect(() => {
    // If address is connected, update the address in the blue card if present
    if (address) {
      const cardAddr = document.querySelector('[layer-name="•••  6b0e"] span');
      if (cardAddr) cardAddr.textContent = shortAddr(address);
    }
    const discBtn = document.querySelector('[layer-name="Disconnect"]');
    if (discBtn && onDisconnect) {
      discBtn.addEventListener('click', onDisconnect);
    }
  }, [address, onDisconnect]);

  return (
    <div 
      className="figma-direct-container-wrap" 
      dangerouslySetInnerHTML={{ __html: rawHtml }} 
    />
  );
}
`;

fs.writeFileSync('apps/web/components/FigmaBentoContainer.tsx', fileContent);
console.log('SUCCESS');
