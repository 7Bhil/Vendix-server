import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator.js';
import { PublicShopService } from './public-shop.service.js';
import { TrackVisitDto } from './dto/track-visit.dto.js';
import { GetShopProductsDto } from './dto/get-shop-products.dto.js';
import { CreateReportDto } from './dto/create-report.dto.js';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validateSlug(slug: string): string {
  const normalized = (slug || '').trim().toLowerCase();
  if (!normalized || !SLUG_REGEX.test(normalized)) {
    throw new BadRequestException('Le format du slug de boutique est invalide.');
  }
  return normalized;
}

@Public()
@Controller(['api/v1/public/shop', 'public/shop', 'api/v1/public', 'public'])
export class PublicShopController {
  constructor(private readonly publicShopService: PublicShopService) {}

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('reports')
  @HttpCode(HttpStatus.CREATED)
  async createReport(@Body() dto: CreateReportDto) {
    return this.publicShopService.createReport(dto);
  }

  @Get(':slug')
  async getShopBySlug(@Param('slug') slug: string) {
    return this.publicShopService.getShopBySlug(validateSlug(slug));
  }

  @Get(':slug/products')
  async getShopProducts(
    @Param('slug') slug: string,
    @Query() query?: GetShopProductsDto,
  ) {
    return this.publicShopService.getShopProducts(validateSlug(slug), query);
  }

  @Get(':slug/products/:id')
  async getShopProductById(
    @Param('slug') slug: string,
    @Param('id') id: string,
  ) {
    return this.publicShopService.getShopProductById(validateSlug(slug), id);
  }

  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post(':slug/track-visit')
  @HttpCode(HttpStatus.OK)
  async trackVisit(
    @Param('slug') slug: string,
    @Body() dto?: TrackVisitDto,
  ) {
    return this.publicShopService.trackVisit(validateSlug(slug), dto);
  }

  @Get('og/shop/:slug')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async getShopOpenGraph(@Param('slug') slug: string) {
    const cleanSlug = validateSlug(slug);
    const shop = await this.publicShopService.getShopBySlug(cleanSlug);
    const clientBase = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
    const targetUrl = `${clientBase}/boutique/${cleanSlug}`;
    const title = String(shop?.name || 'Boutique Vendix').replace(/"/g, '&quot;');
    const desc = `Découvrez les articles de ${title} et commandez directement sur WhatsApp.`.replace(/"/g, '&quot;');
    const image = String(shop?.logo_url || '').replace(/"/g, '&quot;');

    return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>${title} — Vendix</title>
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  ${image ? `<meta property="og:image" content="${image}" />` : ''}
  <meta property="og:url" content="${targetUrl}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta http-equiv="refresh" content="0;url=${targetUrl}" />
</head>
<body>
  <script>window.location.replace(${JSON.stringify(targetUrl)});</script>
  <p>Redirection vers <a href="${targetUrl}">${title}</a>...</p>
</body>
</html>`;
  }

  @Get('og/shop/:slug/product/:id')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async getProductOpenGraph(
    @Param('slug') slug: string,
    @Param('id') id: string,
  ) {
    const cleanSlug = validateSlug(slug);
    const [shop, product] = await Promise.all([
      this.publicShopService.getShopBySlug(cleanSlug),
      this.publicShopService.getShopProductById(cleanSlug, id),
    ]);
    const clientBase = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
    const targetUrl = `${clientBase}/boutique/${cleanSlug}/produit/${id}`;
    const price = Number(product?.product_units?.[0]?.retail_price ?? 0);
    const formattedPrice = new Intl.NumberFormat('fr-FR').format(price) + ' FCFA';
    const title = `${product?.name || 'Article'} — ${formattedPrice}`.replace(/"/g, '&quot;');
    const desc = `Disponible chez ${shop?.name || 'Vendix'}. Commandez facilement sur WhatsApp.`.replace(/"/g, '&quot;');
    const image = String(product?.image_url || shop?.logo_url || '').replace(/"/g, '&quot;');

    return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <meta property="og:type" content="product" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  ${image ? `<meta property="og:image" content="${image}" />` : ''}
  <meta property="og:url" content="${targetUrl}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta http-equiv="refresh" content="0;url=${targetUrl}" />
</head>
<body>
  <script>window.location.replace(${JSON.stringify(targetUrl)});</script>
  <p>Redirection vers <a href="${targetUrl}">${title}</a>...</p>
</body>
</html>`;
  }
}

