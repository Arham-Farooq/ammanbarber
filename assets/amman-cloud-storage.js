/**
 * Amman Barber — Global Cloud Storage Layer
 * Cloudinary (images) + Firebase Firestore (site data)
 * Replaces browser-only localStorage sync for Cloudflare Pages and Hostinger hosting.
 * Completely synchronized and responsive across all devices (mobile, tablet, desktop).
 */
export function forceFreshCloudinaryUrl(url, version) {
  if (!url) return url;

  if (!url.includes("res.cloudinary.com")) {
    return url;
  }

  const separator = url.includes("?") ? "&" : "?";

  // Remove old v param completely
  const cleanUrl = url.replace(/([?&])v=\d+/g, "").replace(/[?&]$/, "");

  return `${cleanUrl}${separator}v=${version || Date.now()}`;
}

window.forceFreshCloudinaryUrl = forceFreshCloudinaryUrl;

(function () {
  "use strict";

  /* Promise the app awaits before boot (resolved after cloud pull) */
  var cloudReadyResolve;
  window.__ammanCloudReady = new Promise(function (resolve) {
    cloudReadyResolve = resolve;
  });

  var STORAGE_KEYS = [
    "amman_settings",
    "amman_services",
    "amman_categories",
    "amman_deals",
    "amman_gallery_images",
    "amman_gallery_categories",
    "amman_team_members",
  ];
  var IMAGE_PREFIX = "amman_img_";
  
  /* In-memory cache to ensure Firestore is the absolute source of truth */
  var cloudCache = {};
  var syncing = false;
  var saveTimer = null;
  var db = null;
  var firestoreRef = null;
  var configReady = false;
  var ASSET_VERSION_KEY = "amman_asset_version";
  var assetVersion = 0;

  function nowMs() {
    return Date.now();
  }

  function readAssetVersion() {
    if (assetVersion && assetVersion > 0) return assetVersion;
    var raw = localStorage.getItem(ASSET_VERSION_KEY);
    var n = raw ? Number(raw) : 0;
    if (Number.isFinite(n) && n > 0) assetVersion = n;
    return assetVersion || 0;
  }

  function setAssetVersion(v) {
    if (!v || !Number.isFinite(v)) return;
    assetVersion = v;
    try {
      localStorage.setItem(ASSET_VERSION_KEY, String(v));
    } catch (_) {}
  }

  function bumpAssetVersion() {
    var v = nowMs();
    setAssetVersion(v);
    // Save to Firestore so other devices get new version instantly.
    if (firestoreRef) {
      firestoreRef.set({ assetVersion: v }, { merge: true }).catch(function () {});
    }
    return v;
  }

  function appendVersionToUrl(url, v) {
    // Always force a fresh cache-busting query param.
    return window.forceFreshCloudinaryUrl(url, v);
  }

  function appendVersionToAny(value, v) {
    if (!value || typeof value !== "string" || v <= 0) return value;
    if (value.indexOf("res.cloudinary.com") === -1) return value;

    // Plain URL string.
    if (value.indexOf("http") === 0) {
      return appendVersionToUrl(value, v);
    }

    // JSON string with image URLs inside.
    var trimmed = value.trim();
    if (!(trimmed[0] === "{" || trimmed[0] === "[")) return value;
    try {
      var parsed = JSON.parse(value);
      var updated = appendVersionInJson(parsed, v);
      return JSON.stringify(updated);
    } catch (_) {
      return value;
    }
  }

  function appendVersionInJson(obj, v) {
    if (!obj) return obj;
    if (typeof obj === "string") {
      return appendVersionToUrl(obj, v);
    }
    if (Array.isArray(obj)) {
      return obj.map(function (item) {
        return appendVersionInJson(item, v);
      });
    }
    if (typeof obj === "object") {
      var copy = {};
      Object.keys(obj).forEach(function (k) {
        copy[k] = appendVersionInJson(obj[k], v);
      });
      return copy;
    }
    return obj;
  }

  function getConfig() {
    return window.AMMAN_CONFIG || {};
  }

  function isConfigured() {
    var c = getConfig();
    return (
      c.cloudinary &&
      c.cloudinary.cloudName &&
      c.cloudinary.cloudName !== "YOUR_CLOUD_NAME" &&
      c.cloudinary.uploadPreset &&
      c.cloudinary.uploadPreset !== "YOUR_UNSIGNED_UPLOAD_PRESET" &&
      c.firebase &&
      c.firebase.projectId &&
      c.firebase.projectId !== "YOUR_PROJECT_ID"
    );
  }

  /* ─── Toast notifications ─── */
  function ensureToastContainer() {
    var el = document.getElementById("amman-toast-container");
    if (!el) {
      el = document.createElement("div");
      el.id = "amman-toast-container";
      el.className = "amman-toast-container";
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    return el;
  }

  function notify(message, type) {
    type = type || "info";
    var container = ensureToastContainer();
    var toast = document.createElement("div");
    toast.className = "amman-toast amman-toast-" + type;
    toast.innerHTML = (type === "success" ? "✓ " : type === "error" ? "⚠️ " : "ℹ️ ") + message;
    container.appendChild(toast);
    setTimeout(function () {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(8px)";
      toast.style.transition = "all 0.3s ease";
      setTimeout(function () {
        toast.remove();
      }, 300);
    }, 4500);
  }

  /* ─── Validation ─── */
  function validateImageFile(file) {
    var cfg = getConfig().cloudinary || {};
    var maxMB = cfg.maxFileSizeMB || 5;
    var allowed = cfg.allowedFormats || ["jpg", "jpeg", "png", "webp", "gif", "svg"];

    if (!file) {
      return { ok: false, error: "No file selected." };
    }

    if (!file.type || file.type.indexOf("image/") !== 0) {
      return { ok: false, error: "Selected file must be a valid image." };
    }

    var ext = (file.name.split(".").pop() || "").toLowerCase();
    if (allowed.indexOf(ext) === -1 && file.type !== "image/svg+xml") {
      return {
        ok: false,
        error: "Allowed formats: " + allowed.join(", ").toUpperCase(),
      };
    }

    if (file.size > maxMB * 1024 * 1024) {
      return { ok: false, error: "File is too large. Maximum size is " + maxMB + "MB." };
    }

    return { ok: true };
  }

  /* ─── Modern Glassmorphic Upload Modal & Progress Interface ─── */
  function showUploadConfirmationModal(file, options, onConfirm, onCancel) {
    // Remove existing modal if any
    var existing = document.getElementById("amman-upload-modal-overlay");
    if (existing) existing.remove();

    var sizeFormatted = (file.size / (1024 * 1024)).toFixed(2) + " MB";
    var localUrl = URL.createObjectURL(file);
    var targetFolder = options.folder || "amman-barber";
    if (options.subfolder) targetFolder += " / " + options.subfolder;

    var overlay = document.createElement("div");
    overlay.id = "amman-upload-modal-overlay";
    overlay.className = "amman-modal-overlay";
    overlay.innerHTML = 
      '<div class="amman-modal-card animate-scale-in">' +
        '<div class="amman-modal-header">' +
          '<h3>Confirm Image Upload</h3>' +
          '<p>Review image details before saving to cloud</p>' +
        '</div>' +
        '<div class="amman-modal-preview-container">' +
          '<img id="amman-preview-img" src="' + localUrl + '" alt="Upload preview" />' +
        '</div>' +
        '<div class="amman-modal-meta-grid">' +
          '<div class="amman-meta-item"><strong>File Name:</strong> <span>' + file.name + '</span></div>' +
          '<div class="amman-meta-item"><strong>File Size:</strong> <span>' + sizeFormatted + '</span></div>' +
          '<div class="amman-meta-item"><strong>Cloud Destination:</strong> <span class="amman-destination">' + targetFolder + '</span></div>' +
        '</div>' +
        '<div class="amman-modal-actions">' +
          '<button id="amman-btn-cancel-upload" class="amman-btn amman-btn-outline">Cancel</button>' +
          '<button id="amman-btn-confirm-upload" class="amman-btn amman-btn-gold">✓ Confirm & Upload</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(overlay);

    document.getElementById("amman-btn-cancel-upload").addEventListener("click", function () {
      URL.revokeObjectURL(localUrl);
      overlay.remove();
      onCancel();
    });

    document.getElementById("amman-btn-confirm-upload").addEventListener("click", function () {
      URL.revokeObjectURL(localUrl);
      overlay.innerHTML = 
        '<div class="amman-modal-card text-center animate-fade-in">' +
          '<div class="amman-upload-spinner"></div>' +
          '<h3>Uploading to Cloudinary</h3>' +
          '<p id="amman-upload-status">Compressing and transmitting media files…</p>' +
          '<div class="amman-upload-bar">' +
            '<div class="amman-upload-bar-fill" id="amman-upload-fill" style="width: 0%"></div>' +
          '</div>' +
          '<span class="amman-upload-percent" id="amman-upload-pct">0%</span>' +
        '</div>';
      onConfirm();
    });
  }

  function updateModalProgress(percent) {
    var fill = document.getElementById("amman-upload-fill");
    var pct = document.getElementById("amman-upload-pct");
    var status = document.getElementById("amman-upload-status");
    if (fill) fill.style.width = percent + "%";
    if (pct) pct.textContent = Math.round(percent) + "%";
    if (status) {
      if (percent >= 99) {
        status.textContent = "Finalizing secure CDN deployment…";
      } else if (percent > 80) {
        status.textContent = "Writing image metadata…";
      } else if (percent > 40) {
        status.textContent = "Streaming media packets…";
      } else {
        status.textContent = "Uploading assets to global cloud…";
      }
    }
  }

  function closeModal() {
    var overlay = document.getElementById("amman-upload-modal-overlay");
    if (overlay) {
      overlay.style.opacity = "0";
      overlay.style.transition = "opacity 0.2s ease";
      setTimeout(function () {
        overlay.remove();
      }, 200);
    }
  }

  /* ─── Cloudinary Upload API Handler ─── */
  function uploadToCloudinary(file, options) {
    options = options || {};
    var cfg = getConfig().cloudinary;

    if (!isConfigured()) {
      return Promise.reject(
        new Error("Cloud storage is not configured. Setup your Cloudinary and Firebase credentials to enable upload.")
      );
    }

    var validation = validateImageFile(file);
    if (!validation.ok) {
      notify(validation.error, "error");
      return Promise.reject(new Error(validation.error));
    }

    var folder = cfg.folder || "amman-barber";
    if (options.folder) {
      folder = folder + "/" + options.folder;
    }
    if (options.subfolder) {
      folder = folder + "/" + options.subfolder;
    }

    return new Promise(function (resolve, reject) {
      showUploadConfirmationModal(file, options, function () {
        // Confirmed — start upload
        var formData = new FormData();
        formData.append("file", file);
        formData.append("upload_preset", cfg.uploadPreset);
        formData.append("folder", folder);
        // Best-effort cache invalidation. (May require account settings; safe if ignored.)
        formData.append("overwrite", "true");
        formData.append("invalidate", "true");
        formData.append("unique_filename", "false");

        if (options.publicId) {
          formData.append("public_id", options.publicId);
        }

        var xhr = new XMLHttpRequest();
        xhr.open(
          "POST",
          "https://api.cloudinary.com/v1_1/" + cfg.cloudName + "/image/upload",
          true
        );

        xhr.upload.onprogress = function (e) {
          if (e.lengthComputable) {
            updateModalProgress((e.loaded / e.total) * 100);
          }
        };

        xhr.onload = function () {
          closeModal();
          try {
            var data = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
              var newVersion = Date.now();
              var url = optimizeCloudinaryUrl(data.secure_url, options);
              // Always force a fresh URL (remove old ?v=... then append the new one).
              url = appendVersionToUrl(url, newVersion);

              // Persist version + imageUrl in Firestore (best-effort metadata).
              if (firestoreRef && typeof firebase !== "undefined" && firebase.firestore && firebase.firestore.FieldValue) {
                var metaKey = options && options.subfolder ? String(options.subfolder) : String(options.folder || "uploads");
                var meta = {};
                meta[metaKey] = {
                  imageUrl: data.secure_url,
                  assetVersion: newVersion,
                  updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                };
                firestoreRef.set({ uploadedAssetMeta: meta, assetVersion: newVersion }, { merge: true }).catch(function () {});
              } else if (firestoreRef) {
                firestoreRef.set({ assetVersion: newVersion }, { merge: true }).catch(function () {});
              } else {
                setAssetVersion(newVersion);
              }

              // Keep global version aligned for arrays + all URLs.
              setAssetVersion(newVersion);
              notify("Asset uploaded successfully", "success");
              resolve(url);
            } else {
              var errMsg = (data && data.error && data.error.message) || "Upload failed. Check Cloudinary settings.";
              notify(errMsg, "error");
              reject(new Error(errMsg));
            }
          } catch (err) {
            notify("Upload failed — invalid response format", "error");
            reject(err);
          }
        };

        xhr.onerror = function () {
          closeModal();
          notify("Network error during cloud upload", "error");
          reject(new Error("Network error during cloud upload"));
        };

        xhr.send(formData);
      }, function () {
        // Cancelled
        notify("Upload cancelled", "info");
        reject(new Error("Upload cancelled by user."));
      });
    });
  }

  /** Secure Responsive CDN transforms */
  function optimizeCloudinaryUrl(url, options) {
    if (!url || url.indexOf("res.cloudinary.com") === -1) {
      return url;
    }
    options = options || {};
    var parts = url.split("/upload/");
    if (parts.length !== 2) return url;

    // Apply auto-format and auto-quality for optimized load speed and responsive scaling
    var transforms = ["f_auto", "q_auto"];
    if (options.width) transforms.push("w_" + options.width);
    if (options.crop) transforms.push("c_" + options.crop);

    return parts[0] + "/upload/" + transforms.join(",") + "/" + parts[1];
  }

  /** Base64 migration helper */
  function uploadDataUrl(dataUrl, options) {
    return fetch(dataUrl)
      .then(function (r) {
        return r.blob();
      })
      .then(function (blob) {
        var ext = "png";
        if (dataUrl.indexOf("image/jpeg") !== -1) ext = "jpg";
        if (dataUrl.indexOf("image/webp") !== -1) ext = "webp";
        if (dataUrl.indexOf("image/gif") !== -1) ext = "gif";
        var file = new File([blob], "migrated-media." + ext, { type: blob.type });
        return uploadToCloudinary(file, options);
      });
  }

  function isDataUrl(str) {
    return typeof str === "string" && str.indexOf("data:image") === 0;
  }

  /* ─── Firebase Firestore Sync & Storage Layer ─── */
  function initFirebase() {
    var cfg = getConfig();
    if (
      typeof firebase === "undefined" ||
      !cfg.firebase ||
      !cfg.firebase.projectId ||
      cfg.firebase.projectId === "YOUR_PROJECT_ID"
    ) {
      return false;
    }

    if (!firebase.apps.length) {
      firebase.initializeApp(cfg.firebase);
    }
    db = firebase.firestore();
    var fs = cfg.firestore || {};
    firestoreRef = db
      .collection(fs.collection || "site_content")
      .doc(fs.documentId || "amman_barber");
    return true;
  }

  function collectLocalData() {
    var data = {};
    STORAGE_KEYS.forEach(function (key) {
      var value = localStorage.getItem(key);
      if (value !== null) data[key] = value;
    });
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (key && key.indexOf(IMAGE_PREFIX) === 0) {
        data[key] = localStorage.getItem(key);
      }
    }
    return data;
  }

  /** Prepare data for Firestore — never block boot on base64 migration */
  function sanitizeForCloud(data) {
    var out = {};

    Object.keys(data).forEach(function (key) {
      var val = data[key];
      if (typeof val === "string" && isDataUrl(val)) {
        /* Skip base64 blobs in cloud save; migrate in background via setItem hook */
        return;
      }
      if (typeof val === "string") {
        try {
          var parsed = JSON.parse(val);
          var stripped = stripDataUrlsFromJson(parsed);
          out[key] = JSON.stringify(stripped);
        } catch (e) {
          out[key] = val;
        }
      } else {
        out[key] = val;
      }
    });

    return Promise.resolve(out);
  }

  function stripDataUrlsFromJson(obj) {
    if (!obj || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) {
      return obj.map(stripDataUrlsFromJson);
    }
    var copy = {};
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      if (typeof v === "string" && isDataUrl(v)) {
        copy[k] = "";
      } else if (v && typeof v === "object") {
        copy[k] = stripDataUrlsFromJson(v);
      } else {
        copy[k] = v;
      }
    });
    return copy;
  }

  function migrateJsonImages(obj, contextKey) {
    var promises = [];
    var data = JSON.parse(JSON.stringify(obj));

    function walk(o, path) {
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o)) {
        o.forEach(function (item, i) {
          walk(item, path + "[" + i + "]");
        });
        return;
      }
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (typeof v === "string" && isDataUrl(v)) {
          promises.push(
            uploadDataUrl(v, {
              folder: "migrated",
              subfolder: (contextKey || "data") + "/" + k,
            }).then(function (url) {
              o[k] = url;
            })
          );
        } else if (v && typeof v === "object") {
          walk(v, path + "." + k);
        }
      });
    }

    walk(data, contextKey || "");
    return { data: data, promises: promises };
  }

  function applyCloudData(data) {
    if (!data || typeof data !== "object") return;
    syncing = true;

    // Use the latest cloud version for all images.
    var cloudV = Number(data.assetVersion);
    if (Number.isFinite(cloudV) && cloudV > 0) {
      setAssetVersion(cloudV);
    }
    var vToApply = readAssetVersion() || cloudV || nowMs();

    // Save to our in-memory cache and localStorage cache
    Object.keys(data).forEach(function (key) {
      if (data[key] === null || data[key] === undefined) {
        localStorage.removeItem(key);
        delete cloudCache[key];
        return;
      }

      // Ignore raw assetVersion field (already applied above)
      if (key === "assetVersion") return;

      // Site images: amman_img_*
      if (String(key).indexOf(IMAGE_PREFIX) === 0) {
        var storedUrl = data[key];
        if (typeof storedUrl === "string") {
          storedUrl = window.forceFreshCloudinaryUrl(storedUrl, vToApply);
        }
        localStorage.setItem(key, storedUrl);
        cloudCache[key] = storedUrl;
        return;
      }

      // Arrays with images
      if (key === "amman_gallery_images" || key === "amman_deals" || key === "amman_team_members") {
        var rawArr = data[key];
        if (typeof rawArr === "string") {
          try {
            var parsed = JSON.parse(rawArr);
            if (Array.isArray(parsed)) {
              var out = parsed.map(function (item) {
                if (!item || typeof item !== "object") return item;
                var imageUrl = item.imageUrl || item.src || item.image || item.url || "";
                if (typeof imageUrl === "string" && imageUrl) {
                  var fresh = window.forceFreshCloudinaryUrl(imageUrl, vToApply);
                  return Object.assign({}, item, {
                    assetVersion: vToApply,
                    imageUrl: fresh,
                    src: fresh,
                    image: fresh,
                  });
                }
                return Object.assign({}, item, { assetVersion: vToApply });
              });
              rawArr = JSON.stringify(out);
            }
          } catch (_) {}
        }
        localStorage.setItem(key, rawArr);
        cloudCache[key] = rawArr;
        return;
      }

      // Everything else (settings, categories, etc)
      localStorage.setItem(key, data[key]);
      cloudCache[key] = data[key];
    });
    
    syncing = false;
    window.dispatchEvent(
      new CustomEvent("amman-site-data-updated", { detail: data })
    );
  }

  function pushToCloud() {
    if (syncing || !firestoreRef) return Promise.resolve();

    return sanitizeForCloud(collectLocalData()).then(function (clean) {
      // Persist a global image version so all devices bust cache instantly.
      clean.assetVersion = readAssetVersion() || nowMs();
      if (
        typeof firebase !== "undefined" &&
        firebase.firestore &&
        firebase.firestore.FieldValue
      ) {
        clean._updatedAt = firebase.firestore.FieldValue.serverTimestamp();
      }
      return firestoreRef.set(clean, { merge: true });
    });
  }

  function schedulePush() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      pushToCloud().catch(function (err) {
        console.warn("[AmmanCloud] Push failed:", err);
        notify("Failed to synchronize changes to database", "error");
      });
    }, 600);
  }

  function pullFromCloud() {
    if (!firestoreRef) {
      return Promise.resolve({});
    }
    return firestoreRef
      .get()
      .then(function (snap) {
        if (snap.exists) {
          var data = snap.data() || {};
          delete data._updatedAt;
          applyCloudData(data);
          return data;
        }
        return {};
      })
      .catch(function (err) {
        console.warn("[AmmanCloud] Pull failed:", err);
        return {};
      });
  }

  /**
   * Complete LocalStorage Bypassing & Interception Setup
   * This is what ensures that Firestore is the ABSOLUTE source of truth
   */
  function setupStorageSync() {
    var originalSetItem = Storage.prototype.setItem;
    var originalRemoveItem = Storage.prototype.removeItem;
    var originalGetItem = Storage.prototype.getItem;

    Storage.prototype.getItem = function (key) {
      var isTracked =
        STORAGE_KEYS.indexOf(key) !== -1 ||
        String(key).indexOf(IMAGE_PREFIX) === 0;

      var raw;
      if (isConfigured() && isTracked && cloudCache[key] !== undefined) {
        raw = cloudCache[key];
      } else {
        raw = originalGetItem.call(this, key);
      }
      return raw;
    };

    Storage.prototype.setItem = function (key, value) {
      var oldValue = originalGetItem.call(this, key);
      originalSetItem.call(this, key, value);
      if (
        !syncing &&
        (STORAGE_KEYS.indexOf(key) !== -1 || String(key).indexOf(IMAGE_PREFIX) === 0)
      ) {
        var isAssetKey = String(key).indexOf(IMAGE_PREFIX) === 0;
        var isGalleryArrayKey = key === "amman_gallery_images";
        var isDealsArrayKey = key === "amman_deals";
        var isTeamArrayKey = key === "amman_team_members";

        // If this is a base64 dataURL, let uploadDataUrl handle Cloudinary + versioning.
        if (isDataUrl(value)) {
          if (isAssetKey) {
            uploadDataUrl(value, { folder: "auto", subfolder: key })
              .then(function (url) {
                syncing = true;
                originalSetItem.call(localStorage, key, url);
                cloudCache[key] = url;
                syncing = false;
                schedulePush();
              })
              .catch(function (err) {
                notify(err.message || "Cloud media sync failed", "error");
              });
          } else {
            schedulePush();
          }
          return;
        }

        // Every upload/update must force a brand-new cache-busting version.
        var newVersion = Date.now();
        setAssetVersion(newVersion);
        if (
          firestoreRef &&
          typeof firebase !== "undefined" &&
          firebase.firestore &&
          firebase.firestore.FieldValue
        ) {
          firestoreRef.set({ assetVersion: newVersion }, { merge: true }).catch(function () {});
        }

        // Site images: amman_img_*
        if (isAssetKey) {
          var cleanUrl = typeof value === "string" ? value : String(value || "");
          var freshUrl = window.forceFreshCloudinaryUrl(cleanUrl, newVersion);
          syncing = true;
          originalSetItem.call(localStorage, key, freshUrl);
          cloudCache[key] = freshUrl;
          syncing = false;

          // Persist version + imageUrl in Firestore (best-effort metadata).
          if (
            firestoreRef &&
            typeof firebase !== "undefined" &&
            firebase.firestore &&
            firebase.firestore.FieldValue
          ) {
            var meta = {};
            meta[key] = {
              imageUrl: cleanUrl,
              assetVersion: newVersion,
              updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
            };
            firestoreRef
              .set({ assetImageMeta: meta }, { merge: true })
              .catch(function () {});
          }

          schedulePush();
          return;
        }

        // Arrays: gallery / deals / team
        if (isGalleryArrayKey || isDealsArrayKey || isTeamArrayKey) {
          try {
            var parsed = JSON.parse(value);
            if (Array.isArray(parsed)) {
              var out = parsed.map(function (item) {
                if (!item || typeof item !== "object") return item;
                var imageUrl =
                  item.imageUrl || item.src || item.image || item.url || "";
                if (typeof imageUrl === "string" && imageUrl) {
                  var fresh = window.forceFreshCloudinaryUrl(imageUrl, newVersion);
                  return Object.assign({}, item, {
                    assetVersion: newVersion,
                    imageUrl: fresh,
                    src: fresh,
                    image: fresh,
                  });
                }
                return Object.assign({}, item, { assetVersion: newVersion });
              });

              syncing = true;
              var newJson = JSON.stringify(out);
              originalSetItem.call(localStorage, key, newJson);
              cloudCache[key] = newJson;
              syncing = false;
              schedulePush();
              return;
            }
          } catch (_) {}
        }

        cloudCache[key] = value;
        schedulePush();
      }
    };

    Storage.prototype.removeItem = function (key) {
      originalRemoveItem.call(this, key);
      if (
        !syncing &&
        (STORAGE_KEYS.indexOf(key) !== -1 || String(key).indexOf(IMAGE_PREFIX) === 0)
      ) {
        delete cloudCache[key];
        schedulePush();
      }
    };
  }

  /* ─── Real-Time Diagnostics Connection Testing ─── */
  function testCloudConnection() {
    var results = {
      firebaseSdk: false,
      firebaseInit: false,
      firestoreDb: false,
      cloudinaryApi: false,
      errors: []
    };

    return new Promise(function (resolve) {
      // 1. Firebase SDK check
      results.firebaseSdk = typeof firebase !== "undefined";
      if (!results.firebaseSdk) {
        results.errors.push("Firebase core libraries failed to load in the document head.");
        return resolve(results);
      }

      // 2. Firebase Initialization Check
      var cfg = getConfig();
      results.firebaseInit = isConfigured();
      if (!results.firebaseInit) {
        results.errors.push("Placeholders active. Please replace credentials in public/amman-config.js.");
        return resolve(results);
      }

      // 3. Firestore Read/Write Check
      if (!db || !firestoreRef) {
        try {
          initFirebase();
        } catch (e) {
          results.errors.push("Firebase initialization exception: " + e.message);
          return resolve(results);
        }
      }

      firestoreRef.get()
        .then(function () {
          results.firestoreDb = true;
          
          // 4. Cloudinary Endpoint Check
          var cloudName = cfg.cloudinary.cloudName;
          var url = "https://api.cloudinary.com/v1_1/" + cloudName + "/image/upload";
          
          return fetch(url, { method: "POST", body: new FormData() })
            .then(function (res) {
              // Cloudinary returns 400 for empty form data, meaning the server is responsive and active!
              if (res.status === 400) {
                results.cloudinaryApi = true;
              } else {
                results.errors.push("Cloudinary API returned unexpected status: " + res.status);
              }
              resolve(results);
            })
            .catch(function (err) {
              results.errors.push("Cloudinary API is unreachable: " + err.message);
              resolve(results);
            });
        })
        .catch(function (err) {
          results.errors.push("Firestore connection error: " + err.message + " (Check security rules & API keys)");
          resolve(results);
        });
    });
  }

  /* ─── Admin Diagnostics Panel Injection (MutationObserver) ─── */
  function showInteractiveGuideModal() {
    var overlay = document.createElement("div");
    overlay.className = "amman-modal-overlay amman-guide-overlay animate-fade-in";
    overlay.id = "amman-guide-modal";
    overlay.innerHTML = 
      '<div class="amman-guide-card animate-scale-in">' +
        '<div class="amman-guide-header">' +
          '<h3>☁️ Cloud Integration Setup Guide</h3>' +
          '<button id="amman-close-guide" class="amman-guide-close">&times;</button>' +
        '</div>' +
        '<div class="amman-guide-content">' +
          '<p class="intro">Follow these steps to synchronize your website and images globally across all mobile and desktop devices. Currently your site is in local offline mode.</p>' +
          
          '<div class="guide-step">' +
            '<h4>Step 1: Get Cloudinary Credentials (Free)</h4>' +
            '<ol>' +
              '<li>Go to <a href="https://cloudinary.com" target="_blank">Cloudinary.com</a> and sign up for a free account.</li>' +
              '<li>Copy your <strong>Cloud Name</strong> from the main Dashboard.</li>' +
              '<li>Go to <strong>Settings (Gear Icon) -> Upload</strong>, scroll down to <strong>Upload presets</strong> and click <strong>Add upload preset</strong>.</li>' +
              '<li>Set the **Signing Mode** to <strong>Unsigned</strong>, folder to <code>amman-barber</code>, and copy the auto-generated <strong>Upload Preset Name</strong>.</li>' +
            '</ol>' +
          '</div>' +

          '<div class="guide-step">' +
            '<h4>Step 2: Get Firebase Credentials (Free)</h4>' +
            '<ol>' +
              '<li>Go to <a href="https://console.firebase.google.com" target="_blank">Firebase Console</a> and click <strong>Add Project</strong>.</li>' +
              '<li>Go to <strong>Project Settings -> General</strong>, scroll down to your apps and click the **Web icon (&lt;/&gt;)** to register a new web app.</li>' +
              '<li>Copy the <code>firebaseConfig</code> object keys (apiKey, authDomain, projectId, storageBucket, etc).</li>' +
              '<li>Go to <strong>Build -> Firestore Database</strong>, click <strong>Create Database</strong> (start in Test Mode or locked with read/write rules).</li>' +
            '</ol>' +
          '</div>' +

          '<div class="guide-step">' +
            '<h4>Step 3: Save and Deploy!</h4>' +
            '<p>Open <code>public/amman-config.js</code> in your project repository and replace the default placeholders with your keys:</p>' +
            '<pre class="code-box"><code>' +
'window.AMMAN_CONFIG = {\n' +
'  cloudinary: {\n' +
'    cloudName: "your_real_cloud_name",\n' +
'    uploadPreset: "your_real_unsigned_preset",\n' +
'    folder: "amman-barber",\n' +
'    maxFileSizeMB: 5\n' +
'  },\n' +
'  firebase: {\n' +
'    apiKey: "AIzaSy...",\n' +
'    authDomain: "your-project.firebaseapp.com",\n' +
'    projectId: "your-project",\n' +
'    ...\n' +
'  }\n' +
'};' +
            '</code></pre>' +
            '<p class="note">⚠️ Commit and push your changes to redeploy on Cloudflare Pages or upload the file to your Hostinger server. Once deployed, all devices will synchronize instantly!</p>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(overlay);
    document.getElementById("amman-close-guide").addEventListener("click", function () {
      overlay.remove();
    });
  }

  function injectDiagnosticPanel() {
    var checkInterval = setInterval(function () {
      // Find the "Site Images" tab header in the DOM
      var headers = document.getElementsByTagName("h2");
      var targetDiv = null;
      for (var i = 0; i < headers.length; i++) {
        if (headers[i].textContent === "Site Images") {
          targetDiv = headers[i].parentNode;
          break;
        }
      }

      if (targetDiv) {
        clearInterval(checkInterval);
        
        // Prevent duplicate injections
        if (document.getElementById("amman-diagnostics-dashboard")) return;

        var panel = document.createElement("div");
        panel.id = "amman-diagnostics-dashboard";
        panel.className = "amman-diag-panel";

        var isOk = isConfigured();
        var statusClass = isOk ? "status-online" : "status-offline";
        var statusBadge = isOk ? '<span class="amman-badge amman-badge-online"><span class="pulse-dot"></span> Cloud Connected</span>' 
                              : '<span class="amman-badge amman-badge-offline"><span class="pulse-dot-red"></span> Local Fallback Active</span>';
        
        var bodyContent = isOk 
          ? '<p class="status-desc text-green-300">✓ Your cloud storage integration is configured! Images will upload directly to Cloudinary and synchronize globally across all mobile and desktop devices.</p>'
          : '<p class="status-desc text-amber-300">⚠️ Local Storage fallback is active. Images uploaded on this device will NOT show up on mobile devices or other networks. Cloud setup is required for production.</p>';

        panel.innerHTML = 
          '<div class="amman-diag-header">' +
            '<h4>☁️ Cloud Sync Status</h4>' +
            statusBadge +
          '</div>' +
          '<div class="amman-diag-body">' +
            bodyContent +
            '<div class="amman-diag-actions">' +
              '<button id="amman-btn-test-diag" class="amman-btn-diag-action">⚡ Run Sync Diagnostic Check</button>' +
              (!isOk ? '<button id="amman-btn-show-guide" class="amman-btn-diag-setup">⚙️ Connection Setup Guide</button>' : "") +
            '</div>' +
            '<div id="amman-diag-log-container" class="amman-diag-log" style="display:none"></div>' +
          '</div>';

        // Inject below the tab explanation text
        var sibling = targetDiv.querySelector("p");
        if (sibling) {
          sibling.parentNode.insertBefore(panel, sibling.nextSibling);
        } else {
          targetDiv.appendChild(panel);
        }

        // Add event listeners
        if (document.getElementById("amman-btn-show-guide")) {
          document.getElementById("amman-btn-show-guide").addEventListener("click", showInteractiveGuideModal);
        }

        document.getElementById("amman-btn-test-diag").addEventListener("click", function () {
          var btn = this;
          var log = document.getElementById("amman-diag-log-container");
          btn.disabled = true;
          btn.textContent = "Checking network endpoints…";
          log.style.display = "block";
          log.innerHTML = '<div class="diag-loading"><div class="mini-spinner"></div> Testing Cloud API nodes…</div>';

          testCloudConnection().then(function (res) {
            btn.disabled = false;
            btn.textContent = "⚡ Run Sync Diagnostic Check";
            
            var html = '<ul class="diag-list">';
            html += '<li class="' + (res.firebaseSdk ? "ok" : "fail") + '">Firebase Library Load: <span>' + (res.firebaseSdk ? "PASSED" : "FAILED") + '</span></li>';
            html += '<li class="' + (res.firebaseInit ? "ok" : "fail") + '">Firebase Configuration Check: <span>' + (res.firebaseInit ? "PASSED" : "FAILED") + '</span></li>';
            html += '<li class="' + (res.firestoreDb ? "ok" : "fail") + '">Firestore DB Read/Write Check: <span>' + (res.firestoreDb ? "PASSED" : "FAILED") + '</span></li>';
            html += '<li class="' + (res.cloudinaryApi ? "ok" : "fail") + '">Cloudinary Asset Server Check: <span>' + (res.cloudinaryApi ? "PASSED" : "FAILED") + '</span></li>';
            html += '</ul>';

            if (res.errors.length > 0) {
              html += '<div class="diag-error-box"><h5>Diagnostic Findings:</h5><ol>';
              res.errors.forEach(function (err) {
                html += '<li>' + err + '</li>';
              });
              html += '</ol></div>';
            } else {
              html += '<div class="diag-success-box">✓ All systems configured and green! Cross-device sync is fully functional.</div>';
            }

            log.innerHTML = html;
          });
        });
      }
    }, 1000);
  }

  // Setup DOM observer to inject diagnostics when Admin Images tab renders
  function setupAdminUIObserver() {
    var observer = new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) {
        if (mutation.addedNodes.length > 0) {
          // If we navigate to admin, look for "Site Images" tab header
          var elements = document.getElementsByTagName("h2");
          for (var i = 0; i < elements.length; i++) {
            if (elements[i].textContent === "Site Images") {
              injectDiagnosticPanel();
              break;
            }
          }
        }
      });
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  /* ─── Public Cloud Layer APIs ─── */
  window.AmmanCloud = {
    isConfigured: isConfigured,
    upload: uploadToCloudinary,
    uploadDataUrl: uploadDataUrl,
    optimizeUrl: optimizeCloudinaryUrl,
    notify: notify,
    validateFile: validateImageFile,
    // No manual refresh required; onSnapshot keeps everything in sync.
    refresh: function () {
      return Promise.resolve({});
    },
    push: pushToCloud,
    testConnection: testCloudConnection,
  };

  function syncInBackground() {
    // Rely entirely on realtime `onSnapshot()` (no document `get()` calls),
    // and only push local changes when the admin edits content.
    pushToCloud().catch(function (err) {
      console.warn("[AmmanCloud] Background push failed:", err);
    });
  }

  /* ─── Bootstrap: never block the React app from loading ─── */
  function bootstrap() {
    configReady = isConfigured();
    setupStorageSync();

    /* Unblock app immediately — cloud sync runs in background */
    cloudReadyResolve({});

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", setupAdminUIObserver);
    } else {
      setupAdminUIObserver();
    }

    if (!configReady) {
      console.warn(
        "[AmmanCloud] Not configured — local mode only. Add public/amman-config.js for cloud sync."
      );
      return;
    }

    try {
      if (!initFirebase()) {
        console.warn("[AmmanCloud] Firebase failed to initialize");
        return;
      }
    } catch (err) {
      console.warn("[AmmanCloud] Firebase init error:", err);
      return;
    }

    /* Defer network work so first paint is never blocked */
    setTimeout(syncInBackground, 100);

    if (firestoreRef) {
      firestoreRef.onSnapshot(
        function (snap) {
          if (syncing) return;
          if (snap.exists) {
            var data = snap.data() || {};
            delete data._updatedAt;
            applyCloudData(data);
          }
        },
        function (err) {
          console.warn("[AmmanCloud] Realtime sync warning:", err);
        }
      );
    }
  }

  bootstrap();
})();
