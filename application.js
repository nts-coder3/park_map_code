    const applicationForm = document.getElementById("application-form");
    const addressInput = document.getElementById("address");
    const latitudeInput = document.getElementById("latitude");
    const longitudeInput = document.getElementById("longitude");
    const imageInput = document.getElementById("images");
    const otherAmenityToggle = document.getElementById("other-amenity-toggle");
    const otherAmenityField = document.getElementById("other-amenity-field");
    const otherAmenityInput = document.getElementById("other-amenity");
    const submitButton = applicationForm.querySelector('button[type="submit"]');
    const formMessage = document.getElementById("form-message");
    const imageList = document.getElementById("image-list");
    const FALLBACK_ERROR = "The application could not be submitted. Please try again.";

    // Messages from our own server and our own file checks are shown as they are. Anything
    // else ("Failed to fetch", a proxy's HTML error page) is not for the visitor to read.
    class FormError extends Error {}

    function formatSize(bytes) {
      return bytes >= 1024 * 1024
        ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }

    // A file input cannot drop one of its files by itself; a DataTransfer can hand it the
    // rest. Browsers without it (very old ones) keep the list without Remove buttons.
    const canRemoveImages = (() => {
      try {
        return typeof DataTransfer === "function" && Boolean(new DataTransfer().files);
      } catch (error) {
        return false;
      }
    })();

    function removeImage(index) {
      const remaining = new DataTransfer();
      Array.from(imageInput.files).forEach((file, position) => {
        if (position !== index) remaining.items.add(file);
      });
      imageInput.files = remaining.files;
      imageInput.setCustomValidity("");
      renderChosenImages();
      // keep the keyboard where it was: on the next Remove button, or back on the picker
      const buttons = imageList.querySelectorAll(".image-remove");
      (buttons[Math.min(index, buttons.length - 1)] || imageInput).focus();
    }

    // The chosen photos, by name and size, so the visitor can see the choice was made,
    // each with a button that takes it off the list.
    function renderChosenImages() {
      imageList.replaceChildren();
      Array.from(imageInput.files).forEach((file, index) => {
        const item = document.createElement("li");
        const name = document.createElement("span");
        const size = document.createElement("span");
        name.className = "image-name";
        name.textContent = file.name;
        size.className = "image-size";
        size.textContent = formatSize(file.size);
        item.append(name, size);
        if (canRemoveImages) {
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "image-remove";
          remove.textContent = "Remove";
          remove.setAttribute("aria-label", `Remove ${file.name}`);
          remove.addEventListener("click", () => removeImage(index));
          item.append(remove);
        }
        imageList.append(item);
      });
    }

    // The number a coordinate field holds, written out plainly: "3.73e1" goes as "37.3".
    // The server takes plain decimals only.
    function coordinateValue(input) {
      if (!Number.isFinite(input.valueAsNumber)) return input.value.trim();
      return input.valueAsNumber.toFixed(7).replace(/\.?0+$/, "");
    }

    otherAmenityToggle.addEventListener("change", () => {
      otherAmenityField.hidden = !otherAmenityToggle.checked;
      otherAmenityInput.required = otherAmenityToggle.checked;
      if (!otherAmenityToggle.checked) otherAmenityInput.value = "";
    });

    // The three location fields are checked together, so a message on one of them goes away
    // when any of them changes. Otherwise the browser keeps refusing the form over the
    // address even after both coordinates are filled in.
    const locationInputs = [addressInput, latitudeInput, longitudeInput];
    locationInputs.forEach((input) => {
      input.addEventListener("input", () => locationInputs.forEach((field) => field.setCustomValidity("")));
    });
    imageInput.addEventListener("change", () => {
      imageInput.setCustomValidity("");
      renderChosenImages();
    });

    applicationForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const hasAddress = addressInput.value.trim().length > 0;
      const hasLatitude = latitudeInput.value.trim().length > 0;
      const hasLongitude = longitudeInput.value.trim().length > 0;

      addressInput.setCustomValidity("");
      latitudeInput.setCustomValidity("");
      longitudeInput.setCustomValidity("");

      if (hasLatitude !== hasLongitude) {
        if (hasLatitude && !hasLongitude) {
          longitudeInput.setCustomValidity("Enter longitude to complete the coordinates, or provide an address.");
        } else if (!hasLatitude && hasLongitude) {
          latitudeInput.setCustomValidity("Enter latitude to complete the coordinates, or provide an address.");
        }
      } else if (!hasAddress && !hasLatitude && !hasLongitude) {
        addressInput.setCustomValidity("Enter a street address or both latitude and longitude.");
      }

      if (!applicationForm.reportValidity()) return;

      if (imageInput.files.length > 5) {
        imageInput.setCustomValidity("Select no more than 5 images.");
        imageInput.reportValidity();
        return;
      }

      imageInput.setCustomValidity("");
      const allowedImageTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
      const selectedImages = Array.from(imageInput.files);
      const totalImageSize = selectedImages.reduce((total, image) => total + image.size, 0);
      // site-status.js can set a smaller total: on Vercel one request carries at most
      // 4.5 MB, and photos grow by a third on the way.
      const totalLimitMb = Number(document.documentElement.dataset.photoLimitMb) || 10;
      const eachLimitMb = Math.min(4, totalLimitMb);
      if (selectedImages.some((image) => (
        !allowedImageTypes.includes(image.type) || image.size > eachLimitMb * 1024 * 1024
      ))) {
        imageInput.setCustomValidity(`Each image must be a JPG, PNG, GIF, or WebP file no larger than ${eachLimitMb} MB.`);
        imageInput.reportValidity();
        return;
      }
      if (totalImageSize > totalLimitMb * 1024 * 1024) {
        imageInput.setCustomValidity(`The total size of your images must be no more than ${totalLimitMb} MB.`);
        imageInput.reportValidity();
        return;
      }

      submitButton.disabled = true;
      submitButton.textContent = "Submitting...";
      formMessage.hidden = true;
      formMessage.classList.remove("form-message--error");

      try {
        const images = await Promise.all(selectedImages.map((image) => new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve({
            name: image.name,
            type: image.type,
            data: String(reader.result).split(",")[1]
          });
          reader.onerror = () => reject(new FormError(`Could not read ${image.name}.`));
          reader.readAsDataURL(image);
        })));
        const response = await fetch("/api/applications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: document.getElementById("email").value.trim(),
            parkName: document.getElementById("park-name").value.trim(),
            address: addressInput.value.trim(),
            latitude: coordinateValue(latitudeInput),
            longitude: coordinateValue(longitudeInput),
            amenities: Array.from(applicationForm.querySelectorAll('input[name="amenities"]:checked'))
              .map((amenity) => amenity.value),
            otherAmenity: otherAmenityToggle.checked ? otherAmenityInput.value.trim() : "",
            otherAmenitySelected: otherAmenityToggle.checked,
            images
          })
        });
        let result = null;
        try {
          result = await response.json();
        } catch (parseError) {
          result = null; // not JSON: for example the host's error page
        }
        if (!response.ok) {
          if (response.status === 413 && !(result && result.error)) {
            throw new FormError("Your photos are too large to send together. Choose fewer or smaller photos.");
          }
          throw new FormError((result && result.error) || FALLBACK_ERROR);
        }
        if (!result || !result.id) {
          throw new FormError(FALLBACK_ERROR);
        }

        formMessage.textContent = "Application submitted for review. We’ll email you when a decision is made.";
        formMessage.hidden = false;
        applicationForm.reset();
        renderChosenImages();
        otherAmenityField.hidden = true;
        otherAmenityInput.required = false;
      } catch (error) {
        formMessage.textContent = error instanceof FormError ? error.message : FALLBACK_ERROR;
        formMessage.classList.add("form-message--error");
        formMessage.hidden = false;
      } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Submit application";
      }
    });
