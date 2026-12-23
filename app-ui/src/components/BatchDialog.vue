<template>
  <v-dialog v-model="show" aria-role="dialog" :max-width="cropping ? 900 : 620" persistent aria-modal @keydown.stop="_onKeys">
    <v-card>
      <v-card-title>
        {{ deleted ? $t('batch-dialog.page-deleted') : message }}
      </v-card-title>
      <v-card-text>
        <div class="d-flex flex-wrap flex-row-reverse">
          <template v-if="!cropping">
            <v-btn small color="primary" text :disabled="busy" @click.prevent="next">{{ $t('batch-dialog.btn-next') }}</v-btn>
            <v-btn v-if="onFinish && (!onEdit || pages > 0)" small color="green" text :disabled="busy" @click.prevent="finish">{{ $t('batch-dialog.btn-finish') }}</v-btn>
            <v-btn v-if="onRescan && !deleted" small text :disabled="busy" @click.prevent="rescan">{{ $t('batch-dialog.btn-rescan') }}</v-btn>
            <v-btn small text color="warning" :disabled="busy" @click.prevent="cancel">{{ $t('batch-dialog.btn-cancel') }}</v-btn>
          </template>
          <template v-else>
            <v-btn small color="primary" text :disabled="busy" @click.prevent="applyCrop">
              <v-icon class="mr-1" :icon="mdiCheck" />{{ $t('batch-dialog.btn-apply') }}
            </v-btn>
            <v-btn small text color="warning" :disabled="busy" @click.prevent="cropping = false">
              <v-icon class="mr-1" :icon="mdiClose" />{{ $t('batch-dialog.btn-cancel-crop') }}
            </v-btn>
          </template>
        </div>

        <div v-if="canEdit && !cropping" class="d-flex flex-wrap mt-2">
          <v-btn icon variant="text" :title="$t('batch-dialog.rotate-left')" :disabled="busy" @click.prevent="edit({ action: 'rotate', degrees: 270 })">
            <v-icon :icon="mdiRotateLeft" />
          </v-btn>
          <v-btn icon variant="text" :title="$t('batch-dialog.rotate-right')" :disabled="busy" @click.prevent="edit({ action: 'rotate', degrees: 90 })">
            <v-icon :icon="mdiRotateRight" />
          </v-btn>
          <v-btn icon variant="text" :title="$t('batch-dialog.crop')" :disabled="busy" @click.prevent="startCrop">
            <v-icon :icon="mdiCrop" />
          </v-btn>
          <v-spacer />
          <v-btn icon variant="text" color="error" :title="$t('batch-dialog.delete-page')" :disabled="busy" @click.prevent="edit({ action: 'delete' })">
            <v-icon :icon="mdiDelete" />
          </v-btn>
        </div>

        <div v-if="cropping" class="d-flex flex-wrap align-center mt-2 mb-2">
          <v-menu offset-y>
            <template #activator="{ props }">
              <v-btn color="primary" v-bind="props">{{ $t('scan.paperSize') }}</v-btn>
            </template>
            <v-list dense>
              <v-list-item @click="choosePaper(null)">
                <v-list-item-title>{{ $t('batch-dialog.free-crop') }}</v-list-item-title>
              </v-list-item>
              <v-list-item v-for="(item, i) in paperSizes" :key="i" @click="choosePaper(item)">
                <v-list-item-title>{{ item.name }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-menu>
          <v-btn v-if="paper" class="ml-2" variant="text" @click="flipPaper">{{ $t('batch-dialog.flip') }}</v-btn>
        </div>

        <cropper v-if="cropping" ref="cropper" :key="cropKey" class="batch-cropper" :src="imageSrc"
          :stencil-props="stencilProps" :transition-time="10" :wheel-resize="false" />
        <v-img v-else-if="image" :src="imageSrc" contain />
      </v-card-text>
      <v-card-actions />
    </v-card>
  </v-dialog>
</template>

<script>
import { mdiCheck, mdiClose, mdiCrop, mdiDelete, mdiRotateLeft, mdiRotateRight } from '@mdi/js';
import { Cropper } from 'vue-advanced-cropper';
import Constants from '../classes/constants';

import 'vue-advanced-cropper/dist/style.css';

export default {
  name: 'BatchDialog',

  components: {
    Cropper
  },

  setup() {
    return {
      mdiCheck,
      mdiClose,
      mdiCrop,
      mdiDelete,
      mdiRotateLeft,
      mdiRotateRight
    };
  },

  data() {
    return {
      message: null,
      image: null,
      index: null,
      pages: 0,
      paperSizes: [],
      show: false,
      busy: false,
      deleted: false,
      cropping: false,
      cropKey: 0,
      paper: null,
      flip: false,
      onFinish: null,
      onNext: null,
      onRescan: null,
      onEdit: null,
      onCancel: null,
    };
  },

  computed: {
    imageSrc() {
      return this.image ? `data:image/jpeg;base64,${this.image}` : null;
    },

    // Only a manual batch sends an image and a page number to edit
    canEdit() {
      return !!(this.onEdit && this.image && !this.deleted);
    },

    stencilProps() {
      if (!this.paper) {
        return {};
      }
      const { x, y } = this.paper.dimensions;
      return { aspectRatio: this.flip ? y / x : x / y };
    }
  },

  methods: {
    _onKeys(event) {
      if (event.keyCode === Constants.Keys.enter && !this.cropping && !this.busy) {
        this.next();
      }
    },

    finish() {
      this.show = false;
      if (this.onFinish) {
        this.onFinish();
      }
    },

    rescan() {
      this.show = false;
      if (this.onRescan) {
        this.onRescan();
      }
    },

    next() {
      this.show = false;
      if (this.onNext) {
        this.onNext();
      }
    },

    cancel() {
      this.show = false;
      if (this.onCancel) {
        this.onCancel();
      }
    },

    async edit(payload) {
      this.busy = true;
      try {
        const result = await this.onEdit({ index: this.index, ...payload });
        this.image = result.image;
        this.pages = result.pages;
        this.deleted = payload.action === 'delete';
        this.cropping = false;
      } catch {
        // The owner of onEdit has already told the user what went wrong
      } finally {
        this.busy = false;
      }
    },

    startCrop() {
      this.paper = null;
      this.flip = false;
      this.cropKey += 1;
      this.cropping = true;
    },

    choosePaper(paper) {
      this.paper = paper;
      this.flip = false;
      this.fitSelection();
    },

    flipPaper() {
      this.flip = !this.flip;
      this.fitSelection();
    },

    // Largest selection of the chosen paper shape which fits the page. The user
    // then moves or resizes it.
    fitSelection() {
      this.$nextTick(() => {
        const cropper = this.$refs.cropper;
        const ratio = this.stencilProps.aspectRatio;
        if (!cropper || !ratio) {
          return;
        }
        const page = cropper.imageSize;
        const width = Math.min(page.width, page.height * ratio);
        cropper.setCoordinates({ width, height: width / ratio, left: 0, top: 0 });
      });
    },

    applyCrop() {
      const { coordinates } = this.$refs.cropper.getResult();
      const page = this.$refs.cropper.imageSize;
      const fraction = n => Math.min(Math.max(n, 0), 1);
      this.edit({
        action: 'crop',
        area: {
          left: fraction(coordinates.left / page.width),
          top: fraction(coordinates.top / page.height),
          width: fraction(coordinates.width / page.width),
          height: fraction(coordinates.height / page.height)
        }
      });
    },

    open(options) {
      this.message = options.message;
      this.image = options.image;
      this.index = options.index;
      this.pages = options.pages || 0;
      this.paperSizes = options.paperSizes || [];
      this.onFinish = options.onFinish;
      this.onRescan = options.onRescan;
      this.onNext = options.onNext;
      this.onEdit = options.onEdit;
      this.onCancel = options.onCancel;
      this.deleted = false;
      this.cropping = false;
      this.busy = false;
      this.show = true;
    }
  }
};
</script>
